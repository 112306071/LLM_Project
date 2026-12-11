/**
 * 結案（SPEC 6.6）：比對兇手與關鍵證物、由大模型判定動機與手法、評分、產生推理回顧。
 * 這是唯一會把真相送到前端的地方（玩家已經指認，遊戲結束）。
 */
import { z } from 'zod';
import { llmJson } from '@/lib/ai/llm';
import { AppError } from '@/lib/errors';
import { buildReview } from '@/lib/game/review';
import { scoreAccusation } from '@/lib/game/scoring';
import { DIFFICULTY_CONFIG } from './difficulty';
import { accompliceAllowed } from './puzzleTypes';
import { judgeSystemPrompt, judgeUserPrompt } from './prompts/judge';
import { NO_ACCOMPLICE, type AccuseParts, type AccuseResult, type CaseFile, type CaseReview } from './types';

const id = z.string().trim().min(1).max(60);
const answer = z.string().trim().max(300);

export const AccuseRequestSchema = z.object({
  sealed: z.string().min(1).max(500_000),
  culpritId: id,
  evidenceClueId: id.optional(),
  motive: answer.optional(),
  method: answer.optional(),
  accompliceId: id.optional(),
  stats: z.object({
    questionsLeft: z.number().int().min(0).max(100),
    hintsUsed: z.number().int().min(0).max(10),
  }),
  progress: z.object({
    unlockedClueIds: z.array(id).max(60),
    questionsBySuspect: z.record(z.string(), z.number().int().min(0).max(100)),
    presentations: z.array(z.object({ suspectId: id, clueId: id, brokeLie: z.boolean() })).max(100),
  }),
});
export type AccuseRequest = z.infer<typeof AccuseRequestSchema>;

export const JudgeSchema = z.object({
  motive: z.boolean(),
  method: z.boolean(),
  comment: z.string().trim().min(1).max(400),
});

/** 依難度檢查必填欄位（SPEC 第 4 節 accuseRequires），缺了回 BAD_REQUEST。 */
export function checkRequired(caseFile: CaseFile, input: AccuseRequest): void {
  if (!caseFile.suspects.some((s) => s.id === input.culpritId)) {
    throw new AppError('BAD_REQUEST', '請從嫌疑人中選出兇手');
  }
  const requires = DIFFICULTY_CONFIG[caseFile.difficulty].accuseRequires;
  if (requires.includes('evidence') && !input.evidenceClueId) {
    throw new AppError('BAD_REQUEST', '請選出定罪的關鍵證物');
  }
  if (requires.includes('motive') && !input.motive) {
    throw new AppError('BAD_REQUEST', '請寫出兇手的動機');
  }
  if (requires.includes('method') && !input.method) {
    throw new AppError('BAD_REQUEST', '請寫出行兇手法');
  }
  // 困難版一律要回答共犯（沒有共犯選「無」），玩家不能從畫面得知這案有沒有共犯
  if (accompliceAllowed(caseFile.difficulty)) {
    const answer = input.accompliceId;
    const valid =
      answer === NO_ACCOMPLICE ||
      (answer !== input.culpritId && caseFile.suspects.some((s) => s.id === answer));
    if (!valid) throw new AppError('BAD_REQUEST', '請選出共犯；認為沒有共犯請選「無」');
  }
}

function nameOf(caseFile: CaseFile, suspectId?: string): string {
  return caseFile.suspects.find((s) => s.id === suspectId)?.name ?? '（未指認）';
}

/** 簡單難度不用大模型，講評由程式依回顧組成。 */
export function programComment(
  caseFile: CaseFile,
  input: Pick<AccuseRequest, 'evidenceClueId'>,
  parts: AccuseParts,
  review: CaseReview,
): string {
  const culprit = nameOf(caseFile, caseFile.truth.culpritId);
  const key = caseFile.truth.keyContradictions[0];
  const keyClue = caseFile.clues.find((c) => key?.clueIds.includes(c.id));
  if (!parts.culprit) {
    return `可惜，兇手其實是${culprit}。關鍵在於：${key?.description ?? '證物與證詞的矛盾'}。`;
  }
  const broke = review.contradictions.every((c) => c.lieBroken);
  if (parts.evidence) {
    return broke
      ? `漂亮！你指出了${culprit}，審問時也當面用證物戳破了他的謊言。`
      : `兇手和關鍵證物都對了！下次可以把「${keyClue?.name}」直接拿給${culprit}看，當面戳破他的說法。`;
  }
  const chosen = caseFile.clues.find((c) => c.id === input.evidenceClueId)?.name ?? '你選的證物';
  return `兇手沒錯，但「${chosen}」不是定罪的關鍵；真正的關鍵是「${keyClue?.name}」——${key?.description}。`;
}

export async function accuse(caseFile: CaseFile, input: AccuseRequest): Promise<AccuseResult> {
  checkRequired(caseFile, input);
  const { truth, difficulty } = caseFile;
  const config = DIFFICULTY_CONFIG[difficulty];
  const requires = config.accuseRequires;
  const review = buildReview(caseFile, input.progress);

  const parts: AccuseParts = { culprit: input.culpritId === truth.culpritId };
  if (requires.includes('evidence')) {
    parts.evidence = truth.keyContradictions.some((k) =>
      k.clueIds.includes(input.evidenceClueId ?? ''),
    );
  }
  if (accompliceAllowed(difficulty)) {
    parts.accomplice = input.accompliceId === (truth.accompliceId ?? NO_ACCOMPLICE);
  }

  let judgeComment: string;
  const asks = { motive: requires.includes('motive'), method: requires.includes('method') };
  if (asks.motive || asks.method) {
    const { data } = await llmJson(
      'big',
      [
        {
          role: 'system',
          content: judgeSystemPrompt({
            culpritName: nameOf(caseFile, truth.culpritId),
            accompliceName: truth.accompliceId ? nameOf(caseFile, truth.accompliceId) : undefined,
            truthMotive: truth.motive,
            truthMethod: truth.method,
            accusedName: nameOf(caseFile, input.culpritId),
            culpritCorrect: parts.culprit,
            asks,
            playerMotive: input.motive,
            playerMethod: input.method,
            review,
          }),
        },
        { role: 'user', content: judgeUserPrompt() },
      ],
      JudgeSchema,
      { temperature: 0.2, maxTokens: 800, reasoningEffort: 'low', label: 'accuse:judge' },
    );
    if (asks.motive) parts.motive = data.motive;
    if (asks.method) parts.method = data.method;
    judgeComment = data.comment;
  } else {
    judgeComment = programComment(caseFile, input, parts, review);
  }

  const { score, grade, breakdown } = scoreAccusation({
    difficulty,
    parts,
    questionsLeft: Math.min(input.stats.questionsLeft, config.maxQuestions),
    hintsUsed: Math.min(input.stats.hintsUsed, config.hints),
    liesBroken: review.contradictions.filter((c) => c.lieBroken).length,
  });

  return {
    correct: parts.culprit,
    parts,
    score,
    grade,
    scoreBreakdown: breakdown,
    reveal: {
      truth,
      ...(caseFile.puzzleType ? { puzzleType: caseFile.puzzleType } : {}),
      ...(caseFile.stars !== undefined ? { stars: caseFile.stars } : {}),
      suspectsReveal: caseFile.suspects.map((s) => ({
        id: s.id,
        secret: s.secret?.content,
        lies: s.lies.map((l) => `「${l.claim}」——實際上：${l.truth}`),
      })),
    },
    review,
    judgeComment,
  };
}
