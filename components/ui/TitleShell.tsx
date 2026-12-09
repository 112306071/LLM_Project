import { TitleHero } from './TitleHero';

/** 伺服器先輸出的開場畫面（遊戲畫面要讀 localStorage，只在瀏覽器渲染）。 */
export function TitleShell({ note = '載入中…' }: { note?: string }) {
  return (
    <TitleHero>
      <p className="mt-8 flex h-14 items-center text-sm text-stone-500">{note}</p>
    </TitleHero>
  );
}
