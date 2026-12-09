'use client';

import { useRouter } from 'next/navigation';
import { hasSavedGame, useGameStore } from '@/lib/game/store';
import { TitleHero } from '@/components/ui/TitleHero';

/** 開場畫面：標題＋「開始」按鈕；有未完成的一局時也可以直接繼續。 */
export function TitleScreen({ onStart }: { onStart: () => void }) {
  const router = useRouter();
  const saved = useGameStore(hasSavedGame);
  const savedTitle = useGameStore((s) => s.publicCase?.publicInfo.title);

  return (
    <TitleHero>
      <p className="max-w-md animate-fade-up leading-8 text-stone-300 [animation-delay:500ms]">
        審問嫌疑人、蒐集證物，
        <br className="sm:hidden" />
        從證詞的破綻裡找出真兇。
      </p>
      <div className="mt-6 flex animate-fade-up flex-col items-center gap-4 [animation-delay:800ms]">
        <button
          type="button"
          autoFocus
          onClick={onStart}
          className="h-14 min-w-48 rounded-sm border border-amber-500 bg-amber-600/90 px-10 font-serif text-2xl font-bold tracking-[0.5em] text-stone-950 shadow-[0_0_40px_rgba(245,158,11,0.25)] transition hover:bg-amber-500 hover:shadow-[0_0_60px_rgba(245,158,11,0.45)] focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-950 focus-visible:outline-none"
        >
          開始
        </button>
        {saved && (
          <button
            type="button"
            onClick={() => router.push('/play')}
            className="text-sm text-amber-300/90 underline-offset-4 hover:text-amber-200 hover:underline"
          >
            繼續上一局：{savedTitle}
          </button>
        )}
      </div>
    </TitleHero>
  );
}
