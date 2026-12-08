import { runOutline } from '@/lib/case/pipeline/outline';
import { OutlineRequestSchema } from '@/lib/case/pipeline/requests';
import { sealDraft } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

// OpenAI 推理模型寫長篇 JSON 約需 1～2 分鐘；300 秒是 Vercel 免費方案（Fluid compute）的上限，M9 部署時確認
export const maxDuration = 300;

/** 管線第 1 步：大綱與真相。只回傳加密的草稿。 */
export const POST = postHandler(OutlineRequestSchema, async ({ difficulty, theme, feedback }) => {
  const draft = await runOutline({ difficulty, theme, feedback });
  return { draftSealed: sealDraft(draft) };
});
