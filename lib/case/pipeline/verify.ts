import { z } from 'zod';
import { llmJson } from '@/lib/ai/llm';
import { verifySolveSystemPrompt, verifySolveUserPrompt } from '../prompts/verifySolve';
import { verifyTrivialSystemPrompt, verifyTrivialUserPrompt } from '../prompts/verifyTrivial';
import type { CaseFile, VerificationResult } from '../types';
import { checkStructure } from './structural';

/** 猜對且信心達到這個值，就判定案件太簡單（SPEC 6.3 第 3 步）。 */
export const TRIVIAL_CONFIDENCE = 0.7;

const text = z.string().trim().min(1);

export interface SolveAnswer {
  culpritId: string;
  accompliceId?: string | null;
  motive: string;
  method: string;
  reasoning: string;
}

export interface TrivialGuess {
  culpritId: string;
  confidence: number;
  reasoning: string;
}

function normalize(value: string): string {
  return value.replace(/[\s「」『』"'（）()]/g, '').toLowerCase();
}

/**
 * 模型有時會把 culpritId 填成姓名（甚至簡體字），這裡先把「id 或姓名」對應回 id；
 * 對應不到就原樣保留，交給 schema 判定為格式錯誤，讓 chatJson 帶著有效 id 清單重試一次。
 */
export function resolveSuspectId(caseFile: CaseFile, raw: string): string {
  const value = normalize(raw);
  const exact = caseFile.suspects.find(
    (s) => normalize(s.id) === value || normalize(s.name) === value,
  );
  if (exact) return exact.id;
  const contained = caseFile.suspects.filter(
    (s) => value.includes(normalize(s.name)) || value.includes(normalize(s.id)),
  );
  return contained.length === 1 ? contained[0].id : raw.trim();
}

function suspectIdSchema(caseFile: CaseFile) {
  const ids = caseFile.suspects.map((s) => s.id);
  return z.preprocess(
    (v) => (typeof v === 'string' ? resolveSuspectId(caseFile, v) : v),
    z.string().refine((id) => ids.includes(id), {
      message: `必須是嫌疑人的 id，只能是：${ids.join('、')}`,
    }),
  );
}

/** 依案件建 schema：culpritId／accompliceId 必須是這份案件的嫌疑人 id。 */
export function solveAnswerSchema(caseFile: CaseFile): z.ZodType<SolveAnswer> {
  // v1.17 起困難版的共犯是選填：依這份案件有沒有共犯，而不是依難度
  const accomplice = caseFile.truth.accompliceId
    ? suspectIdSchema(caseFile)
      : z.preprocess(() => null, z.null()).optional();
  return z.object({
    culpritId: suspectIdSchema(caseFile),
    accompliceId: accomplice,
    motive: text,
    method: text,
    reasoning: text,
  });
}

export function trivialGuessSchema(caseFile: CaseFile): z.ZodType<TrivialGuess> {
  return z.object({
    culpritId: suspectIdSchema(caseFile),
    confidence: z.coerce.number().min(0).max(1),
    reasoning: text,
  });
}

export interface VerifyOutcome {
  passed: boolean;
  verification: VerificationResult;
  /** 失敗原因（繁體中文），交給下一輪 outline 參考 */
  feedback: string[];
}

export type VerifyStep = 'structural' | 'solvable' | 'notTrivial';

const NOT_RUN = '未執行（前一步未通過）';

function nameOf(caseFile: CaseFile, id: string | null | undefined): string {
  if (!id) return '（無）';
  return caseFile.suspects.find((s) => s.id === id)?.name ?? id;
}

/** 有解檢查的判定：兇手要對；困難版的共犯也要對。動機、手法記錄在 answer 供人工檢視。 */
export function judgeSolve(
  caseFile: CaseFile,
  answer: SolveAnswer,
): VerificationResult['solvable'] {
  const culpritOk = answer.culpritId === caseFile.truth.culpritId;
  const accompliceOk =
    !caseFile.truth.accompliceId || answer.accompliceId === caseFile.truth.accompliceId;
  const summary = [
    `兇手：${nameOf(caseFile, answer.culpritId)}`,
    ...(caseFile.truth.accompliceId ? [`共犯：${nameOf(caseFile, answer.accompliceId)}`] : []),
    `動機：${answer.motive}`,
    `手法：${answer.method}`,
  ].join('；');
  return { passed: culpritOk && accompliceOk, answer: summary, reasoning: answer.reasoning };
}

export function judgeTrivial(
  caseFile: CaseFile,
  guess: TrivialGuess,
): VerificationResult['notTrivial'] {
  const tooEasy =
    guess.culpritId === caseFile.truth.culpritId && guess.confidence >= TRIVIAL_CONFIDENCE;
  return { passed: !tooEasy, guessedCulpritId: guess.culpritId, confidence: guess.confidence };
}

export function solveFeedback(caseFile: CaseFile, answer: SolveAnswer): string[] {
  const feedback: string[] = [];
  if (answer.culpritId !== caseFile.truth.culpritId) {
    feedback.push(
      `有解檢查未通過：偵探看完所有證物與證詞後，認為兇手是「${nameOf(caseFile, answer.culpritId)}」而不是真兇。請讓關鍵矛盾更明確：兇手的證詞要能和某項證物直接對照出破綻，誤導線索也要能被合理解釋。`,
    );
  }
  if (caseFile.truth.accompliceId && answer.accompliceId !== caseFile.truth.accompliceId) {
    feedback.push(
      `有解檢查未通過：偵探找不出共犯（猜的是「${nameOf(caseFile, answer.accompliceId)}」）。共犯替兇手作的假證詞也要有證物能戳破。`,
    );
  }
  return feedback;
}

export function trivialFeedback(guess: TrivialGuess): string[] {
  return [
    `太簡單：只看簡報與初始公開的證物，就能以 ${guess.confidence} 的信心猜中兇手。簡報與初始證物不可透露兇手的動機或可疑舉動，能指向兇手的證物要改成需要審問才能取得。`,
  ];
}

/**
 * 驗證一份案件：結構 → 有解 → 不太簡單，任一步失敗就停止並回傳 feedback。
 * 結構檢查不花額度；後兩步各呼叫大模型 1 次。
 */
export async function verifyCase(
  caseFile: CaseFile,
  onStep?: (step: VerifyStep) => void,
): Promise<VerifyOutcome> {
  onStep?.('structural');
  const structural = checkStructure(caseFile);
  if (!structural.passed) {
    return {
      passed: false,
      verification: {
        structural,
        solvable: { passed: false, answer: '', reasoning: NOT_RUN },
        notTrivial: { passed: false, guessedCulpritId: '', confidence: 0 },
      },
      feedback: structural.errors.map((e) => `結構檢查：${e}`),
    };
  }

  onStep?.('solvable');
  const { data: answer } = await llmJson(
    'big',
    [
      { role: 'system', content: verifySolveSystemPrompt(caseFile) },
      { role: 'user', content: verifySolveUserPrompt() },
    ],
    solveAnswerSchema(caseFile),
    // 推理模型的思考也算在 maxTokens 裡；困難案件常思考 1500～2000 tokens，2000 會被截斷
    { temperature: 0.2, maxTokens: 4000, reasoningEffort: 'medium', label: 'verify:solve' },
  );
  const solvable = judgeSolve(caseFile, answer);
  if (!solvable.passed) {
    return {
      passed: false,
      verification: {
        structural,
        solvable,
        notTrivial: { passed: false, guessedCulpritId: '', confidence: 0 },
      },
      feedback: solveFeedback(caseFile, answer),
    };
  }

  onStep?.('notTrivial');
  const { data: guess } = await llmJson(
    'big',
    [
      { role: 'system', content: verifyTrivialSystemPrompt(caseFile) },
      { role: 'user', content: verifyTrivialUserPrompt() },
    ],
    trivialGuessSchema(caseFile),
    { temperature: 0.2, maxTokens: 800, reasoningEffort: 'low', label: 'verify:trivial' },
  );
  const notTrivial = judgeTrivial(caseFile, guess);
  return {
    passed: notTrivial.passed,
    verification: { structural, solvable, notTrivial },
    feedback: notTrivial.passed ? [] : trivialFeedback(guess),
  };
}
