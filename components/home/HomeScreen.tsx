'use client';

import { useRouter } from 'next/navigation';
import { DIFFICULTIES } from '@/lib/case/difficulty';
import { DIFFICULTY_LABEL, DIFFICULTY_TAGLINE, difficultyRules } from '@/lib/game/labels';
import { hasSavedGame, useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';
import { Folder } from '@/components/ui/Folder';

/** 選難度（按下開場畫面的「開始」之後）。 */
export function HomeScreen({ onBackToTitle }: { onBackToTitle: () => void }) {
  const router = useRouter();
  const saved = useGameStore(hasSavedGame);
  const savedTitle = useGameStore((s) => s.publicCase?.publicInfo.title);
  const chooseDifficulty = useGameStore((s) => s.chooseDifficulty);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 animate-fade-in flex-col gap-10 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-800 pb-5">
        <div>
          <p className="text-sm tracking-[0.3em] text-amber-500/80">第一步</p>
          <h1 className="mt-1 font-serif text-4xl font-bold tracking-widest">選擇難度</h1>
        </div>
        <Button variant="ghost" onClick={onBackToTitle}>
          ← 回標題畫面
        </Button>
      </header>

      {saved && (
        <section className="flex flex-col items-center gap-3 rounded-md border border-amber-700/60 bg-amber-950/30 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <p className="text-sm text-amber-400">有一局還沒結束</p>
            <p className="font-serif text-lg font-semibold">{savedTitle}</p>
          </div>
          <Button onClick={() => router.push('/play')}>繼續上一局</Button>
        </section>
      )}

      <section aria-label="難度" className="flex flex-col gap-4">
        {saved && <p className="text-sm text-stone-500">開新局會取代上一局。</p>}
        <div className="grid gap-6 sm:grid-cols-3">
          {DIFFICULTIES.map((d, i) => (
            <Folder key={d} tab={`檔案 No.0${i + 1}`} onClick={() => chooseDifficulty(d)}>
              <span className="font-serif text-3xl font-black tracking-widest text-amber-400">
                {DIFFICULTY_LABEL[d]}
              </span>
              <span className="text-sm text-stone-300">{DIFFICULTY_TAGLINE[d]}</span>
              <ul className="mt-3 space-y-1 border-t border-dashed border-stone-700 pt-3 text-xs text-stone-400">
                {difficultyRules(d).map((rule) => (
                  <li key={rule}>・{rule}</li>
                ))}
              </ul>
            </Folder>
          ))}
        </div>
      </section>
    </div>
  );
}
