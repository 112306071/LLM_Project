import { activeModels } from '@/lib/ai/llm';
import { assembleCaseFile, nextPendingSuspectId } from '@/lib/case/pipeline/draft';
import { DraftRequestSchema } from '@/lib/case/pipeline/requests';
import { verifyCase } from '@/lib/case/pipeline/verify';
import { seal, unsealDraft } from '@/lib/case/seal';
import { toPublicCase } from '@/lib/case/toPublicCase';
import { AppError } from '@/lib/errors';
import { postHandler } from '@/lib/http';

// OpenAI 推理模型寫長篇 JSON 約需 1～2 分鐘；300 秒是 Vercel 免費方案（Fluid compute）的上限，M9 部署時確認
export const maxDuration = 300;

/**
 * 管線第 4 步：組成案件並驗證。
 * 通過才回傳正式的 sealed 與 publicCase；不通過只回傳 feedback。
 * 被退回的案件不會拿來玩，feedback 只供下一輪 outline 參考，所以提到它的內容不算洩漏答案。
 */
export const POST = postHandler(DraftRequestSchema, async ({ draftSealed }) => {
  const draft = unsealDraft(draftSealed);
  if (nextPendingSuspectId(draft) || !draft.clues || !draft.imagePrompts) {
    throw new AppError('BAD_REQUEST', '草稿尚未完成，請先完成嫌疑人與證物步驟');
  }
  const caseFile = assembleCaseFile(draft, activeModels());
  const outcome = await verifyCase(caseFile);
  if (!outcome.passed) return { passed: false, feedback: outcome.feedback };

  caseFile.meta.verification = outcome.verification;
  return { passed: true, sealed: seal(caseFile), publicCase: toPublicCase(caseFile) };
});
