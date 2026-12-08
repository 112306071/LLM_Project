import { accuse, AccuseRequestSchema } from '@/lib/case/accuse';
import { unseal } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

export const maxDuration = 120;

/** 結案（SPEC 6.6）：玩家指認後才回傳真相、分數與推理回顧。 */
export const POST = postHandler(AccuseRequestSchema, async (input) => {
  const caseFile = unseal(input.sealed);
  return accuse(caseFile, input);
});
