/** /api/image 的請求格式與「這張圖要畫什麼」（SPEC 6.7）。 */
import { z } from 'zod';
import { buildImagePrompt } from '@/lib/ai/imageStyle';
import { generateImage, seedFrom, type FetchLike } from '@/lib/ai/image';
import { AppError } from '@/lib/errors';
import type { CaseFile } from './types';

export const ImageRequestSchema = z.object({
  sealed: z.string().min(1).max(500_000),
  kind: z.enum(['scene', 'portrait']),
  suspectId: z.string().trim().min(1).max(60).optional(),
});
export type ImageApiRequest = z.infer<typeof ImageRequestSchema>;

/** 取出劇本裡寫好的英文描述；肖像要指定嫌疑人。 */
export function imageDescription(caseFile: CaseFile, input: ImageApiRequest): string {
  if (input.kind === 'scene') return caseFile.imagePrompts.scene;
  const portrait = input.suspectId ? caseFile.imagePrompts.portraits[input.suspectId] : undefined;
  if (!portrait) throw new AppError('BAD_REQUEST', '找不到這位嫌疑人的肖像描述');
  return portrait;
}

export async function caseImage(
  caseFile: CaseFile,
  input: ImageApiRequest,
  fetcher?: FetchLike,
): Promise<{ image: string | null }> {
  const description = imageDescription(caseFile, input);
  const image = await generateImage(
    {
      kind: input.kind,
      prompt: buildImagePrompt(input.kind, description),
      seed: seedFrom(`${caseFile.id}:${input.kind}:${input.suspectId ?? ''}`),
    },
    fetcher,
  );
  return { image };
}
