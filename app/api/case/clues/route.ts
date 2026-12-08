import { runClues } from '@/lib/case/pipeline/clues';
import { nextPendingSuspectId } from '@/lib/case/pipeline/draft';
import { DraftRequestSchema } from '@/lib/case/pipeline/requests';
import { sealDraft, unsealDraft } from '@/lib/case/seal';
import { AppError } from '@/lib/errors';
import { postHandler } from '@/lib/http';

// OpenAI 推理模型寫長篇 JSON 約需 1～2 分鐘；300 秒是 Vercel 免費方案（Fluid compute）的上限，M9 部署時確認
export const maxDuration = 300;

/** 管線第 3 步：證物與生圖 prompt。 */
export const POST = postHandler(DraftRequestSchema, async ({ draftSealed }) => {
  const draft = unsealDraft(draftSealed);
  if (nextPendingSuspectId(draft)) {
    throw new AppError('BAD_REQUEST', '嫌疑人尚未全部完成，請先完成嫌疑人步驟');
  }
  return { draftSealed: sealDraft(await runClues(draft)) };
});
