import { caseImage, ImageRequestSchema } from '@/lib/case/image';
import { unseal } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

// OpenAI 最久 90 秒，再試備援各 60 秒；Hobby 方案上限 300 秒（2026-12-09 線上實測可用）
export const maxDuration = 300;

/** 生成現場圖或肖像（SPEC 6.7）。失敗回 { image: null }，前端顯示預設插圖。 */
export const POST = postHandler(ImageRequestSchema, async (input) => {
  const caseFile = unseal(input.sealed);
  return caseImage(caseFile, input);
});
