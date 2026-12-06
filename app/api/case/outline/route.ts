import { runOutline } from '@/lib/case/pipeline/outline';
import { OutlineRequestSchema } from '@/lib/case/pipeline/requests';
import { sealDraft } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

export const maxDuration = 120;

/** 管線第 1 步：大綱與真相。只回傳加密的草稿。 */
export const POST = postHandler(OutlineRequestSchema, async ({ difficulty, theme, feedback }) => {
  const draft = await runOutline({ difficulty, theme, feedback });
  return { draftSealed: sealDraft(draft) };
});
