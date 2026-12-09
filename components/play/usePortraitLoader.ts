'use client';

import { useEffect } from 'react';
import {
  forEachLimited,
  PORTRAIT_CONCURRENCY,
  PORTRAIT_SIZE,
  requestPortrait,
} from '@/lib/game/portraits';
import { sceneImageRequest } from '@/lib/game/sceneImage';
import { shrinkImage } from '@/lib/game/shrinkImage';
import { useGameStore } from '@/lib/game/store';

/** 有案件時在背景補畫還沒有的嫌疑人頭像（失敗就繼續用名字首字當頭像）。 */
export function usePortraitLoader() {
  const caseId = useGameStore((s) => s.publicCase?.id);
  const sealed = useGameStore((s) => s.sealed);
  const generating = useGameStore((s) => s.phase === 'generating');

  useEffect(() => {
    if (!caseId || !sealed || generating) return;
    void (async () => {
      // 現場圖先畫（同一頁的 SceneImage 已經先發出請求）
      await sceneImageRequest(caseId);
      const { publicCase, portraits } = useGameStore.getState();
      if (publicCase?.id !== caseId) return;
      const missing = publicCase.suspects.map((s) => s.id).filter((id) => !portraits[id]);
      await forEachLimited(missing, PORTRAIT_CONCURRENCY, async (suspectId) => {
        const image = await requestPortrait(caseId, suspectId, sealed);
        if (!image) return;
        const small = await shrinkImage(image, PORTRAIT_SIZE).catch(() => null);
        if (small) useGameStore.getState().setPortrait(caseId, suspectId, small);
      });
    })();
  }, [caseId, sealed, generating]);
}
