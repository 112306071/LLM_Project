'use client';

import { useRouter } from 'next/navigation';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

/** 審問室要到 M5 才做；先放一個能回去的畫面，不讓遊戲卡住。 */
export function RoomPlaceholder() {
  const router = useRouter();
  const title = useGameStore((s) => s.publicCase?.publicInfo.title);
  const questionsLeft = useGameStore((s) => s.questionsLeft);

  return (
    <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <p className="text-sm text-amber-400">{title}</p>
      <h1 className="text-3xl font-bold">審問室施工中</h1>
      <p className="text-stone-300">
        審問嫌疑人的功能會在下一個階段完成。你的進度已經存好（剩餘提問 {questionsLeft} 次）。
      </p>
      <div className="flex gap-3">
        <Button variant="secondary" onClick={() => useGameStore.setState({ phase: 'briefing' })}>
          回到案情簡報
        </Button>
        <Button variant="ghost" onClick={() => router.push('/')}>
          回首頁
        </Button>
      </div>
    </div>
  );
}
