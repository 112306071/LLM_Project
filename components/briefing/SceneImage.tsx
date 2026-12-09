'use client';

import { useEffect, useState } from 'react';
import { requestSceneImage } from '@/lib/game/sceneImage';
import { useGameStore } from '@/lib/game/store';
import { ScenePlaceholder } from './ScenePlaceholder';

/** 現場圖：已經有就直接顯示；沒有就先顯示預設插圖＋「繪製中」，背景向後端要圖（SPEC 8-4）。 */
export function SceneImage({ setting }: { setting: string }) {
  const image = useGameStore((s) => s.sceneImage);
  const caseId = useGameStore((s) => s.publicCase?.id);
  const sealed = useGameStore((s) => s.sealed);
  // 這個案件的要圖請求結束了（成功或失敗）
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const loading = !image && caseId !== undefined && settledFor !== caseId;

  useEffect(() => {
    if (image || !caseId || !sealed) return;
    let active = true;
    void requestSceneImage(caseId, sealed).then((result) => {
      if (result) useGameStore.getState().setSceneImage(caseId, result);
      if (active) setSettledFor(caseId);
    });
    return () => {
      active = false;
    };
  }, [image, caseId, sealed]);

  if (image) {
    return (
      <figure className="relative aspect-video w-full overflow-hidden rounded-lg border border-stone-800 shadow-2xl shadow-black/60">
        {/* data URL，不需要 next/image 的最佳化 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image}
          alt={`案發現場：${setting}`}
          className="h-full w-full animate-fade-in object-cover"
        />
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-4 pt-8 pb-2 text-xs text-stone-300">
          案發現場｜{setting}
        </figcaption>
      </figure>
    );
  }
  return (
    <div className="relative">
      <ScenePlaceholder setting={setting} />
      {loading && (
        <p
          aria-live="polite"
          className="absolute top-3 right-3 animate-pulse rounded bg-stone-950/80 px-2 py-1 text-xs text-stone-300"
        >
          現場圖繪製中…
        </p>
      )}
    </div>
  );
}
