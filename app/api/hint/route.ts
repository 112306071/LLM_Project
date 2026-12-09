import { giveHint, HintRequestSchema } from '@/lib/case/hint';
import { unseal } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

export const maxDuration = 120;

/** 提示（SPEC 6.5）：只指出該問誰、該對照什麼，不說出兇手。 */
export const POST = postHandler(HintRequestSchema, async (input) => {
  const caseFile = unseal(input.sealed);
  return giveHint(caseFile, input);
});
