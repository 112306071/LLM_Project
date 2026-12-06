import { listCases } from '@/lib/case/catalog';
import { CaseListRequestSchema } from '@/lib/case/pipeline/requests';
import { postHandler } from '@/lib/http';

/** 選關卡畫面：列出該難度的精選案件摘要（不含劇透）。 */
export const POST = postHandler(CaseListRequestSchema, async ({ difficulty }) => ({
  cases: listCases(difficulty),
}));
