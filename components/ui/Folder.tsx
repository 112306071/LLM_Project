import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 資料夾標籤上的字，例如「檔案 No.01」 */
  tab: string;
  /** 虛線的空白卷宗（AI 生成） */
  blank?: boolean;
  /** 右上角的印章字，例如「精選」 */
  stamp?: string;
  children: ReactNode;
}

/** 卷宗資料夾樣式的選項卡片（選難度、選關卡用）。 */
export function Folder({ tab, blank = false, stamp, children, className = '', ...props }: Props) {
  return (
    <button
      type="button"
      className={`group flex flex-col text-left transition duration-200 hover:-translate-y-1 focus-visible:-translate-y-1 focus-visible:outline-none disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      {...props}
    >
      <span
        className={`ml-3 rounded-t-md border border-b-0 px-3 pt-1 pb-0.5 font-mono text-xs tracking-wider ${
          blank
            ? 'border-dashed border-amber-700/70 text-amber-500/80'
            : 'border-folder-edge bg-folder text-stone-400 group-hover:text-amber-300'
        }`}
      >
        {tab}
      </span>
      <span
        className={`relative flex flex-1 flex-col gap-2 overflow-hidden rounded-md border p-5 shadow-lg shadow-black/40 transition-colors group-hover:border-amber-500 group-focus-visible:border-amber-400 ${
          blank
            ? 'border-dashed border-amber-700/70 bg-amber-950/15'
            : 'border-folder-edge bg-folder bg-[linear-gradient(160deg,rgba(255,255,255,0.035),transparent_45%)]'
        }`}
      >
        {stamp && (
          <span
            aria-hidden
            className="absolute top-3 right-3 rotate-12 rounded-sm border-2 border-red-800/70 px-1.5 font-serif text-xs font-bold tracking-widest text-red-700/80"
          >
            {stamp}
          </span>
        )}
        {children}
      </span>
    </button>
  );
}
