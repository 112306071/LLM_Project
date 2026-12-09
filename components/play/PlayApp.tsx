'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect } from 'react';
import { browser } from 'react-dom';
import { isPlayPhase, useGameStore } from '@/lib/game/store';
import { BriefingScreen } from '@/components/briefing/BriefingScreen';
import { AccuseScreen } from '@/components/accuse/AccuseScreen';
import { GeneratingScreen } from '@/components/generating/GeneratingScreen';
import { RevealScreen } from '@/components/reveal/RevealScreen';
import { RoomScreen } from '@/components/room/RoomScreen';
import { TitleShell } from '@/components/ui/TitleShell';
import { usePortraitLoader } from './usePortraitLoader';

/** /play：依 phase 切換畫面。讀 localStorage，所以只在瀏覽器渲染。 */
export function PlayApp() {
  use(browser('遊戲進度存在 localStorage'));
  const router = useRouter();
  const phase = useGameStore((s) => s.phase);
  const hasCase = useGameStore((s) => Boolean(s.sealed && s.publicCase));
  const playable = isPlayPhase(phase) && (phase === 'generating' || hasCase);
  usePortraitLoader();

  // 沒有進行中的案件（例如直接打開 /play）就回首頁
  useEffect(() => {
    if (!playable) router.replace('/');
  }, [playable, router]);

  if (!playable) return <TitleShell note="回到首頁…" />;
  if (phase === 'generating') return <GeneratingScreen />;
  if (phase === 'briefing') return <BriefingScreen />;
  if (phase === 'accusing') return <AccuseScreen />;
  if (phase === 'revealed') return <RevealScreen />;
  return <RoomScreen />;
}
