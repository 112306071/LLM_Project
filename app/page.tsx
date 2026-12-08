import { Suspense } from 'react';
import { HomeApp } from '@/components/home/HomeApp';
import { TitleShell } from '@/components/ui/TitleShell';

/** 首頁與選關卡（SPEC 第 8 節 1、2）。 */
export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<TitleShell />}>
        <HomeApp />
      </Suspense>
    </main>
  );
}
