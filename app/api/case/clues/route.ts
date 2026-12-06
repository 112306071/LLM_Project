import { runClues } from '@/lib/case/pipeline/clues';
import { nextPendingSuspectId } from '@/lib/case/pipeline/draft';
import { DraftRequestSchema } from '@/lib/case/pipeline/requests';
import { sealDraft, unsealDraft } from '@/lib/case/seal';
import { AppError } from '@/lib/errors';
import { postHandler } from '@/lib/http';

export const maxDuration = 120;

/** 管線第 3 步：證物與生圖 prompt。 */
export const POST = postHandler(DraftRequestSchema, async ({ draftSealed }) => {
  const draft = unsealDraft(draftSealed);
  if (nextPendingSuspectId(draft)) {
    throw new AppError('BAD_REQUEST', '嫌疑人尚未全部完成，請先完成嫌疑人步驟');
  }
  return { draftSealed: sealDraft(await runClues(draft)) };
});
