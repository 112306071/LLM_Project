import { loadCase } from '@/lib/case/catalog';
import { curatedImages } from '@/lib/case/curatedImages';
import { CaseLoadRequestSchema } from '@/lib/case/pipeline/requests';
import { seal } from '@/lib/case/seal';
import { toPublicCase } from '@/lib/case/toPublicCase';
import { postHandler } from '@/lib/http';

/** 載入一份精選案件：真相只以 sealed 形式離開後端；附上事先畫好的圖（有的話）。 */
export const POST = postHandler(CaseLoadRequestSchema, async ({ caseId }) => {
  const caseFile = loadCase(caseId);
  return {
    sealed: seal(caseFile),
    publicCase: toPublicCase(caseFile),
    images: curatedImages(caseFile.id) ?? null,
  };
});
