/** 生圖的固定風格後綴與尺寸（SPEC 6.7）。 */
export type ImageKind = 'scene' | 'portrait';

export const IMAGE_STYLE: Record<ImageKind, string> = {
  scene: 'noir digital illustration, moody lamp light, cinematic, no people, no text, no labels',
  portrait: 'noir portrait illustration, head and shoulders, dark plain background, no text',
};

export const IMAGE_SIZE: Record<ImageKind, { width: number; height: number }> = {
  scene: { width: 1024, height: 576 },
  portrait: { width: 512, height: 512 },
};

/** 劇本裡的英文描述＋固定風格。 */
export function buildImagePrompt(kind: ImageKind, description: string): string {
  return `${description.trim().replace(/[.,\s]+$/, '')}, ${IMAGE_STYLE[kind]}`;
}
