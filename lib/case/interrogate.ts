/**
 * 審問（SPEC 6.4）：只用這位嫌疑人自己的資料組 prompt，呼叫小模型，
 * 再做洩密檢查與證物解鎖的白名單過濾。
 */
import { z } from 'zod';
import type { LlmMessage } from '@/lib/ai/groq';
import { llmJson } from '@/lib/ai/llm';
import { AppError } from '@/lib/errors';
import { checkLeak, SAFE_FALLBACK_REPLY } from './leakGuard';
import {
  DEFAULT_PRESENT_QUESTION,
  suspectRoleSystemPrompt,
  suspectRoleUserPrompt,
  type RoleContext,
} from './prompts/suspectRole';
import type { CaseFile, Clue, PublicClue } from './types';

/** history 只取最近幾輪（一輪 = 偵探問一句＋嫌疑人答一句） */
export const HISTORY_ROUNDS = 6;

const clueId = z.string().trim().min(1).max(20);

export const ChatMessageSchema = z.object({
  role: z.enum(['player', 'suspect', 'system']),
  content: z.string().max(2000),
  presentedClueId: clueId.optional(),
  brokeLie: z.boolean().optional(),
  at: z.number(),
});

export const InterrogateRequestSchema = z
  .object({
    sealed: z.string().min(1).max(500_000),
    suspectId: z.string().trim().min(1).max(60),
    history: z.array(ChatMessageSchema).max(200).default([]),
    question: z.string().trim().max(300).default(''),
    presentedClueId: clueId.optional(),
    /** 玩家已解鎖的證物 id（出示證物時檢查用；課堂專案不防作弊，見 SPEC 5.1） */
    unlockedClueIds: z.array(clueId).max(60).default([]),
  })
  .refine((b) => b.question.length > 0 || b.presentedClueId, {
    message: '請輸入問題或出示證物',
  });
export type InterrogateRequest = z.infer<typeof InterrogateRequestSchema>;

export interface InterrogateResult {
  reply: string;
  unlockedClues: PublicClue[];
  brokeLie: boolean;
}

export const SuspectReplySchema = z.object({
  reply: z.string().trim().min(1).max(800),
  unlockClueIds: z.array(z.string()).default([]),
});

/** 只挑這位嫌疑人自己的資料（CLAUDE.md 規則 2）。 */
export function buildRoleContext(caseFile: CaseFile, suspectId: string): RoleContext {
  const suspect = caseFile.suspects.find((s) => s.id === suspectId);
  if (!suspect) throw new AppError('BAD_REQUEST', '找不到這位嫌疑人');
  const { title, setting, victim, discovery } = caseFile.publicInfo;
  return {
    suspect,
    publicInfo: { title, setting, victim, discovery },
    others: caseFile.suspects
      .filter((s) => s.id !== suspectId)
      .map(({ id, name, age, occupation, relationToVictim }) => ({
        id,
        name,
        age,
        occupation,
        relationToVictim,
      })),
    unlockableClues: caseFile.clues.filter((c) => c.unlock?.suspectId === suspectId),
  };
}

/** 把前端的對話紀錄轉成模型訊息：只取最近 HISTORY_ROUNDS 輪，系統訊息不送。 */
export function recentHistory(
  history: InterrogateRequest['history'],
  clues: Pick<Clue, 'id' | 'name'>[],
): LlmMessage[] {
  const turns = history.filter((m) => m.role !== 'system').slice(-HISTORY_ROUNDS * 2);
  return turns.map((m) => {
    if (m.role === 'suspect') return { role: 'assistant', content: m.content };
    const clue = m.presentedClueId ? clues.find((c) => c.id === m.presentedClueId) : undefined;
    const prefix = clue ? `（偵探出示了證物「${clue.name}」）\n` : '';
    return { role: 'user', content: `${prefix}偵探：${m.content || DEFAULT_PRESENT_QUESTION}` };
  });
}

function toPublicClue({ id, name, description }: Clue): PublicClue {
  return { id, name, description };
}

export async function interrogate(
  caseFile: CaseFile,
  input: InterrogateRequest,
): Promise<InterrogateResult> {
  const ctx = buildRoleContext(caseFile, input.suspectId);
  const { suspect } = ctx;

  let presented: Clue | undefined;
  if (input.presentedClueId) {
    presented = caseFile.clues.find((c) => c.id === input.presentedClueId);
    const owned =
      presented && (presented.initiallyAvailable || input.unlockedClueIds.includes(presented.id));
    if (!presented || !owned) throw new AppError('BAD_REQUEST', '只能出示已經取得的證物');
  }
  const brokenLies = presented
    ? suspect.lies.filter((lie) => lie.breaksOnClueIds.includes(presented.id))
    : [];

  const history = recentHistory(input.history, caseFile.clues);
  const user = suspectRoleUserPrompt({ question: input.question, presented, brokenLies });
  const ask = (strictReminder?: string) =>
    llmJson(
      'small',
      [
        { role: 'system', content: suspectRoleSystemPrompt(ctx, strictReminder) },
        ...history,
        { role: 'user', content: user },
      ],
      SuspectReplySchema,
      { temperature: 0.6, maxTokens: 400, label: `interrogate:${suspect.id}` },
    );

  const leakContext = {
    speakerGuilty: suspect.isCulprit || suspect.isAccomplice,
    guiltyNames: caseFile.suspects.filter((s) => s.isCulprit || s.isAccomplice).map((s) => s.name),
  };
  let { data } = await ask();
  const leak = checkLeak(data.reply, leakContext);
  if (leak.leaked) {
    ({ data } = await ask(leak.reason));
    if (checkLeak(data.reply, leakContext).leaked) {
      data = { reply: SAFE_FALLBACK_REPLY, unlockClueIds: [] };
    }
  }

  // 只接受「由這位嫌疑人透露」的證物，其他 id 忽略
  const unlockedClues = ctx.unlockableClues
    .filter((c) => data.unlockClueIds.includes(c.id))
    .map(toPublicClue);
  return { reply: data.reply, unlockedClues, brokeLie: brokenLies.length > 0 };
}
