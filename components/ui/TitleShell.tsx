import { APP_SUBTITLE, APP_TITLE } from '@/lib/constants';

/** 伺服器先輸出的標題（遊戲畫面要讀 localStorage，只在瀏覽器渲染）。 */
export function TitleShell({ note = '載入中…' }: { note?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <h1 className="text-5xl font-bold tracking-widest">《{APP_TITLE}》</h1>
      <p className="text-lg text-stone-400">{APP_SUBTITLE}</p>
      <p className="text-sm text-stone-500">{note}</p>
    </div>
  );
}
