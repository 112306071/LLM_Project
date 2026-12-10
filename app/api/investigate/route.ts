import { investigate, InvestigateRequestSchema } from '@/lib/case/investigate';
import { unseal } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

/** 調查現場（SPEC 6.8）：不呼叫 AI、不扣提問次數。 */
export const POST = postHandler(InvestigateRequestSchema, async (input) => {
  const caseFile = unseal(input.sealed);
  return investigate(caseFile, input.spotId);
});
