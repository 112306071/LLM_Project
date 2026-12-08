'use client';

import { use } from 'react';
import { browser } from 'react-dom';
import { useGameStore } from '@/lib/game/store';
import { SelectScreen } from '@/components/select/SelectScreen';
import { HomeScreen } from './HomeScreen';

/** 首頁與選關卡（依 phase 切換）。讀 localStorage，所以只在瀏覽器渲染。 */
export function HomeApp() {
  use(browser('遊戲進度存在 localStorage'));
  const phase = useGameStore((s) => s.phase);
  return phase === 'selecting' ? <SelectScreen /> : <HomeScreen />;
}
