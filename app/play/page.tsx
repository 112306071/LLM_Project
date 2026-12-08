import { Suspense } from 'react';
import { PlayApp } from '@/components/play/PlayApp';
import { TitleShell } from '@/components/ui/TitleShell';

/** 遊戲進行中的畫面，依 phase 切換：生成中／簡報／審問室／指認／揭曉（SPEC 第 8 節）。 */
export default function PlayPage() {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<TitleShell />}>
        <PlayApp />
      </Suspense>
    </main>
  );
}
