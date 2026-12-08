'use client';

import { useRouter } from 'next/navigation';
import { DIFFICULTIES } from '@/lib/case/difficulty';
import { APP_SUBTITLE, APP_TITLE } from '@/lib/constants';
import { DIFFICULTY_LABEL, DIFFICULTY_TAGLINE, difficultyRules } from '@/lib/game/labels';
import { hasSavedGame, useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

export function HomeScreen() {
  const router = useRouter();
  const saved = useGameStore(hasSavedGame);
  const savedTitle = useGameStore((s) => s.publicCase?.publicInfo.title);
  const chooseDifficulty = useGameStore((s) => s.chooseDifficulty);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16">
      <header className="text-center">
        <h1 className="text-5xl font-bold tracking-widest">《{APP_TITLE}》</h1>
        <p className="mt-3 text-lg text-stone-400">{APP_SUBTITLE}</p>
        <p className="mt-6 text-stone-300">審問嫌疑人、蒐集證物，從證詞的破綻裡找出真兇。</p>
      </header>

      {saved && (
        <section className="flex flex-col items-center gap-3 rounded-lg border border-amber-700/60 bg-amber-950/30 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <p className="text-sm text-amber-400">有一局還沒結束</p>
            <p className="text-lg font-medium">{savedTitle}</p>
          </div>
          <Button onClick={() => router.push('/play')}>繼續上一局</Button>
        </section>
      )}

      <section aria-labelledby="choose-difficulty" className="flex flex-col gap-4">
        <h2 id="choose-difficulty" className="text-xl font-semibold">
          選擇難度
          {saved && (
            <span className="ml-2 text-sm font-normal text-stone-500">（開新局會取代上一局）</span>
          )}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => chooseDifficulty(d)}
              className="flex flex-col gap-3 rounded-lg border border-stone-700 bg-stone-900/60 p-5 text-left transition-colors hover:border-amber-500 focus-visible:border-amber-500"
            >
              <span className="text-2xl font-bold text-amber-400">{DIFFICULTY_LABEL[d]}</span>
              <span className="text-sm text-stone-300">{DIFFICULTY_TAGLINE[d]}</span>
              <ul className="mt-auto space-y-1 text-xs text-stone-400">
                {difficultyRules(d).map((rule) => (
                  <li key={rule}>・{rule}</li>
                ))}
              </ul>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
