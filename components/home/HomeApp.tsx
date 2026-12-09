'use client';

import { use, useState } from 'react';
import { browser } from 'react-dom';
import { useGameStore } from '@/lib/game/store';
import { SelectScreen } from '@/components/select/SelectScreen';
import { HomeScreen } from './HomeScreen';
import { TitleScreen } from './TitleScreen';

/** 這次瀏覽按過「開始」就不再顯示開場畫面（重新整理頁面才會再出現）。 */
let titleDismissed = false;

/** 開場畫面 → 選難度 → 選關卡（依 phase 切換）。讀 localStorage，所以只在瀏覽器渲染。 */
export function HomeApp() {
  use(browser('遊戲進度存在 localStorage'));
  const phase = useGameStore((s) => s.phase);
  const [started, setStarted] = useState(titleDismissed);

  if (phase === 'selecting') return <SelectScreen />;
  if (!started) {
    return (
      <TitleScreen
        onStart={() => {
          titleDismissed = true;
          setStarted(true);
        }}
      />
    );
  }
  return (
    <HomeScreen
      onBackToTitle={() => {
        titleDismissed = false;
        setStarted(false);
      }}
    />
  );
}
