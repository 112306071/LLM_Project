'use client';

import { useRouter } from 'next/navigation';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

/** 指認畫面要到 M7 才做；先放一個能回去的畫面，不讓遊戲卡住。 */
export function AccusePlaceholder() {
  const router = useRouter();
  const questionsLeft = useGameStore((s) => s.questionsLeft);
  const backToRoom = useGameStore((s) => s.backToRoom);

  return (
    <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <h1 className="text-3xl font-bold">指認兇手</h1>
      <p className="text-stone-300">指認與真相揭曉會在之後的階段完成，你的進度已經存好。</p>
      <div className="flex gap-3">
        {questionsLeft > 0 && (
          <Button variant="secondary" onClick={backToRoom}>
            回到審問室（剩 {questionsLeft} 次提問）
          </Button>
        )}
        <Button variant="ghost" onClick={() => router.push('/')}>
          回首頁
        </Button>
      </div>
    </div>
  );
}
