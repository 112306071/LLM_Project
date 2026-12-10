/**
 * 提示（SPEC 6.5）：程式依推理進度決定「下一步」，大模型只負責把它寫成一句提示。
 * 模型看不到真相（不知道誰是兇手），提示也只會指出該問誰、該對照哪兩項資訊。
 */
import { z } from 'zod';
import { llmJson } from '@/lib/ai/llm';
import { AppError } from '@/lib/errors';
import { buildReview, howToGet, spotOf } from '@/lib/game/review';
import { checkLeak } from './leakGuard';
import { hintSystemPrompt, hintUserPrompt } from './prompts/hint';
import type { AccuseProgress, CaseFile } from './types';

const id = z.string().trim().min(1).max(60);

export const HintRequestSchema = z.object({
  sealed: z.string().min(1).max(500_000),
  unlockedClueIds: z.array(id).max(60),
  notes: z.string().max(5000).default(''),
  /** 審問紀錄（比 SPEC 原本的輸入多，用來判斷證物有沒有拿去質問過） */
  progress: z
    .object({
      questionsBySuspect: z.record(z.string(), z.number().int().min(0).max(100)),
      presentations: z
        .array(z.object({ suspectId: id, clueId: id, brokeLie: z.boolean() }))
        .max(100),
    })
    .optional(),
});
export type HintRequest = z.infer<typeof HintRequestSchema>;

export const HintReplySchema = z.object({ hint: z.string().trim().min(1).max(200) });

/** 下一步：kind 決定提示的方向，text 是不靠模型也能直接給玩家的提示。 */
export interface HintStep {
  kind: 'search' | 'ask' | 'compare' | 'motive' | 'accuse';
  text: string;
}

function nameOf(caseFile: CaseFile, suspectId?: string): string {
  return caseFile.suspects.find((s) => s.id === suspectId)?.name ?? '某人';
}

/** 把「偵探問到當晚有沒有停電…」這種條件改成「當晚有沒有停電…」 */
function topic(condition: string): string {
  return condition.replace(/^偵探(?:問到|問起|提到)?/, '').trim();
}

/**
 * 目前所有說得通的下一步：每個還沒戳破的關鍵矛盾各一個（去調查／去問誰／拿去對照）；
 * 矛盾都戳破了才輪到補動機、手法的證物，最後是去指認。
 */
export function hintCandidates(caseFile: CaseFile, request: HintRequest): HintStep[] {
  const progress: AccuseProgress = {
    unlockedClueIds: request.unlockedClueIds,
    questionsBySuspect: request.progress?.questionsBySuspect ?? {},
    presentations: request.progress?.presentations ?? [],
  };
  const review = buildReview(caseFile, progress);
  const found = new Set(progress.unlockedClueIds);
  const steps: HintStep[] = [];

  for (const k of caseFile.truth.keyContradictions) {
    const status = review.contradictions.find((c) => c.id === k.id);
    if (status?.lieBroken) continue;
    const clues = caseFile.clues.filter((c) => k.clueIds.includes(c.id));
    const missing = clues.find((c) => !c.initiallyAvailable && !found.has(c.id));
    const spot = missing && spotOf(caseFile, missing);
    // 現場找得到的證物先叫玩家去調查（不花提問次數）
    if (spot) {
      steps.push({ kind: 'search', text: `去調查現場的「${spot.name}」，仔細看看那裡有什麼。` });
      continue;
    }
    if (missing?.unlock) {
      steps.push({
        kind: 'ask',
        text: `試著問問${nameOf(caseFile, missing.unlock.suspectId)}：${topic(missing.unlock.condition)}。`,
      });
      continue;
    }
    const clueNames = clues.map((c) => `「${c.name}」`).join('、');
    const liar = caseFile.suspects.find((s) => s.id === k.suspectId);
    const lie = liar?.lies.find((l) => l.breaksOnClueIds.some((cid) => k.clueIds.includes(cid)));
    steps.push({
      kind: 'compare',
      text: lie
        ? `把${clueNames}和${liar?.name}說的「${lie.claim}」對照看看，再拿證物去問他。`
        : `把${clueNames}和${nameOf(caseFile, k.suspectId)}的說法對照看看。`,
    });
  }
  if (steps.length > 0) return dedupe(steps);

  // 關鍵矛盾都戳破了：普通／困難還要動機與手法，提示還沒拿到的非誤導證物
  const pending = caseFile.clues.filter(
    (c) =>
      !c.isRedHerring &&
      !c.initiallyAvailable &&
      !c.unlock?.whenCracked && // 指向共犯的供詞等於說出誰是共犯
      !found.has(c.id) &&
      (c.unlock || spotOf(caseFile, c)),
  );
  if (pending.length > 0) {
    return dedupe(
      pending.map((c) => ({
        kind: 'motive' as const,
        text: `${howToGet(caseFile, c)}，也許能補上動機或手法。`,
      })),
    );
  }
  return [{ kind: 'accuse', text: '關鍵的矛盾你都掌握了，整理一下筆記，可以去指認了。' }];
}

function dedupe(steps: HintStep[]): HintStep[] {
  return steps.filter((step, i) => steps.findIndex((s) => s.text === step.text) === i);
}

/**
 * 從說得通的下一步裡隨機挑一個（v1.11）：提示不再固定照「第一個矛盾 → 第二個矛盾」的順序，
 * 不會把預設的破案順序透露給玩家；每一個仍然是玩家目前真的該做的事。
 * 還沒找到證物的線（去調查、去問誰）優先；都找到了才提示拿證物去對照。
 */
export function nextHintStep(
  caseFile: CaseFile,
  request: HintRequest,
  random: () => number = Math.random,
): HintStep {
  const all = hintCandidates(caseFile, request);
  const finding = all.filter((s) => s.kind === 'search' || s.kind === 'ask');
  const candidates = finding.length > 0 ? finding : all;
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index];
}

export async function giveHint(
  caseFile: CaseFile,
  request: HintRequest,
): Promise<{ hint: string }> {
  const step = nextHintStep(caseFile, request);
  const guiltyNames = caseFile.suspects
    .filter((s) => s.isCulprit || s.isAccomplice)
    .map((s) => s.name);
  try {
    const { data } = await llmJson(
      'big',
      [
        { role: 'system', content: hintSystemPrompt() },
        { role: 'user', content: hintUserPrompt(step, request.notes) },
      ],
      HintReplySchema,
      { temperature: 0.5, maxTokens: 600, reasoningEffort: 'low', label: 'hint' },
    );
    // 模型看不到真相，理論上不會指認兇手；仍然檢查一次
    if (!checkLeak(data.hint, { speakerGuilty: false, guiltyNames }).leaked) return data;
  } catch (error) {
    // 提示是輔助功能：AI 忙碌或格式錯誤時直接用程式寫好的提示，不讓玩家白等
    if (!(error instanceof AppError)) throw error;
  }
  return { hint: step.text };
}
