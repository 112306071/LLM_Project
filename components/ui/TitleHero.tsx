import type { ReactNode } from 'react';
import { APP_SUBTITLE, APP_TITLE } from '@/lib/constants';

/**
 * 開場畫面的主視覺：吊燈、燈光與標題。伺服器先輸出的載入畫面（TitleShell）
 * 和真正的開場畫面共用，載入完成時畫面不會跳動。
 */
export function TitleHero({ children }: { children?: ReactNode }) {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 pt-40 pb-16 text-center">
      {/* 燈光 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 animate-flicker bg-[radial-gradient(ellipse_55%_45%_at_50%_30%,rgba(245,158,11,0.20),transparent_70%)]"
      />
      {/* 四周暗角 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.7)_100%)]"
      />
      <HangingLamp />

      <div className="relative flex flex-col items-center gap-5">
        <p className="animate-fade-up text-sm tracking-[0.5em] text-amber-500/80">{APP_SUBTITLE}</p>
        <h1 className="animate-fade-up font-serif text-6xl font-black tracking-[0.35em] text-stone-100 [animation-delay:150ms] sm:text-8xl">
          {APP_TITLE}
        </h1>
        <div
          aria-hidden
          className="h-px w-48 animate-fade-in bg-gradient-to-r from-transparent via-amber-600/70 to-transparent [animation-delay:400ms]"
        />
        {children}
      </div>
    </div>
  );
}

/** 從畫面頂端垂下來的吊燈 */
function HangingLamp() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 120 150"
      className="absolute top-0 left-1/2 h-36 w-28 -translate-x-1/2 origin-top animate-sway"
    >
      <defs>
        <radialGradient id="bulb" cx="50%" cy="0%" r="80%">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <line x1="60" y1="0" x2="60" y2="96" stroke="#57534e" strokeWidth="2" />
      <path d="M34 124 L86 124 L74 96 L46 96 Z" fill="#78350f" />
      <path d="M34 124 L86 124 L74 96 L46 96 Z" fill="#000" opacity="0.25" />
      <ellipse cx="60" cy="126" rx="26" ry="5" fill="url(#bulb)" />
      <circle cx="60" cy="127" r="5" fill="#fef3c7" className="animate-flicker" />
    </svg>
  );
}
