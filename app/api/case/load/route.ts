import { loadCase } from '@/lib/case/catalog';
import { CaseLoadRequestSchema } from '@/lib/case/pipeline/requests';
import { seal } from '@/lib/case/seal';
import { toPublicCase } from '@/lib/case/toPublicCase';
import { postHandler } from '@/lib/http';

/** 載入一份精選案件：真相只以 sealed 形式離開後端。 */
export const POST = postHandler(CaseLoadRequestSchema, async ({ caseId }) => {
  const caseFile = loadCase(caseId);
  return { sealed: seal(caseFile), publicCase: toPublicCase(caseFile) };
});
