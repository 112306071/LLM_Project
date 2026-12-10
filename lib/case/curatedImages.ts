/**
 * 精選案件事先畫好的圖（`npm run gen:images` 產生）：圖片在 public/cases/<caseId>/，
 * 對照表在 data/cases/images.json。載入精選案件時一起回傳，前端就不必再即時生圖。
 */
import { z } from 'zod';
import manifest from '@/data/cases/images.json';
import { SpotAreaSchema } from './schemas';
import type { CaseImages } from './types';

export const CaseImagesSchema = z.object({
  scene: z.string().startsWith('/cases/').optional(),
  portraits: z.record(z.string(), z.string().startsWith('/cases/')),
  /** 調查點在現場圖上的位置（人工對照圖片標出，SPEC 6.7） */
  spots: z.record(z.string(), SpotAreaSchema).optional(),
});
export const ImageManifestSchema = z.record(z.string(), CaseImagesSchema);
export type ImageManifest = z.infer<typeof ImageManifestSchema>;

let cache: ImageManifest | null = null;

function loadManifest(): ImageManifest {
  cache ??= ImageManifestSchema.parse(manifest);
  return cache;
}

/** 這份精選案件畫好的圖；沒有就回 undefined（前端改為即時生圖）。 */
export function curatedImages(caseId: string): CaseImages | undefined {
  return loadManifest()[caseId];
}
