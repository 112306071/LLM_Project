'use client';

import type { PublicSuspect } from '@/lib/case/types';
import { useGameStore } from '@/lib/game/store';

const SIZE_CLASS = {
  sm: 'size-8 text-sm',
  md: 'size-10 text-lg',
  lg: 'size-14 text-2xl',
  xl: 'size-20 text-3xl',
} as const;

/** 嫌疑人頭像：AI 頭像畫好前（或生成失敗時）顯示名字的第一個字。 */
export function Portrait({
  suspect,
  size = 'md',
}: {
  suspect: Pick<PublicSuspect, 'id' | 'name'>;
  size?: keyof typeof SIZE_CLASS;
}) {
  const image = useGameStore((s) => s.portraits[suspect.id]);
  const base = `${SIZE_CLASS[size]} shrink-0 rounded-full ring-1 ring-stone-600`;
  if (image) {
    return (
      // data URL，不需要 next/image 的最佳化
      // eslint-disable-next-line @next/next/no-img-element
      <img src={image} alt="" aria-hidden className={`${base} animate-fade-in object-cover`} />
    );
  }
  return (
    <span
      aria-hidden
      className={`${base} flex items-center justify-center bg-stone-700 font-serif font-bold text-amber-200`}
    >
      {suspect.name.slice(0, 1)}
    </span>
  );
}
