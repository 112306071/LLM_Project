import { caseImage, ImageRequestSchema } from '@/lib/case/image';
import { unseal } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

// OpenAI 生圖最久 150 秒，失敗再試備援；Vercel 上限見 M9
export const maxDuration = 300;

/** 生成現場圖或肖像（SPEC 6.7）。失敗回 { image: null }，前端顯示預設插圖。 */
export const POST = postHandler(ImageRequestSchema, async (input) => {
  const caseFile = unseal(input.sealed);
  return caseImage(caseFile, input);
});
