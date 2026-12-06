import { nextPendingSuspectId } from '@/lib/case/pipeline/draft';
import { DraftRequestSchema } from '@/lib/case/pipeline/requests';
import { runSuspect } from '@/lib/case/pipeline/suspects';
import { sealDraft, unsealDraft } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

export const maxDuration = 120;

/** 管線第 2 步：每次請求補齊 1 位嫌疑人，前端重複呼叫到 done 為 true。 */
export const POST = postHandler(DraftRequestSchema, async ({ draftSealed }) => {
  let draft = unsealDraft(draftSealed);
  const suspectId = nextPendingSuspectId(draft);
  if (suspectId) draft = await runSuspect(draft, suspectId);
  return { draftSealed: sealDraft(draft), done: !nextPendingSuspectId(draft) };
});
