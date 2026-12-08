import { nextPendingSuspectId } from '@/lib/case/pipeline/draft';
import { DraftRequestSchema } from '@/lib/case/pipeline/requests';
import { runSuspect } from '@/lib/case/pipeline/suspects';
import { sealDraft, unsealDraft } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

// OpenAI 推理模型寫長篇 JSON 約需 1～2 分鐘；300 秒是 Vercel 免費方案（Fluid compute）的上限，M9 部署時確認
export const maxDuration = 300;

/** 管線第 2 步：每次請求補齊 1 位嫌疑人，前端重複呼叫到 done 為 true。 */
export const POST = postHandler(DraftRequestSchema, async ({ draftSealed }) => {
  let draft = unsealDraft(draftSealed);
  const suspectId = nextPendingSuspectId(draft);
  if (suspectId) draft = await runSuspect(draft, suspectId);
  return { draftSealed: sealDraft(draft), done: !nextPendingSuspectId(draft) };
});
