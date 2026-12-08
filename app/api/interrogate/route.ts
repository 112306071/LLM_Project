import { interrogate, InterrogateRequestSchema } from '@/lib/case/interrogate';
import { unseal } from '@/lib/case/seal';
import { postHandler } from '@/lib/http';

export const maxDuration = 60;

/** 審問一位嫌疑人（SPEC 6.4）。回傳只有他說的話、解鎖的證物與是否戳破謊言，不含真相。 */
export const POST = postHandler(InterrogateRequestSchema, async (input) => {
  const caseFile = unseal(input.sealed);
  return interrogate(caseFile, input);
});
