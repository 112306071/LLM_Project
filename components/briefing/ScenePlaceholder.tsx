/** 預設的現場插圖：AI 現場圖還沒好或生成失敗時顯示。 */
export function ScenePlaceholder({ setting }: { setting: string }) {
  return (
    <figure className="relative aspect-video w-full overflow-hidden rounded-lg border border-stone-800">
      <svg
        viewBox="0 0 800 300"
        role="img"
        aria-label="案發現場示意圖：昏暗的房間、檯燈與書桌"
        className="h-full w-full"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="lamp" cx="62%" cy="38%" r="45%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0f0d0b" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="800" height="300" fill="#16130f" />
        <rect x="80" y="40" width="160" height="150" fill="#1f2937" opacity="0.6" />
        <line x1="160" y1="40" x2="160" y2="190" stroke="#0f0d0b" strokeWidth="6" />
        <line x1="80" y1="115" x2="240" y2="115" stroke="#0f0d0b" strokeWidth="6" />
        <rect width="800" height="300" fill="url(#lamp)" />
        <rect x="360" y="200" width="360" height="18" fill="#3f2a1d" />
        <rect x="380" y="218" width="14" height="82" fill="#2c1d14" />
        <rect x="686" y="218" width="14" height="82" fill="#2c1d14" />
        <line x1="500" y1="200" x2="500" y2="130" stroke="#57534e" strokeWidth="5" />
        <path d="M470 130 L530 130 L515 100 L485 100 Z" fill="#b45309" />
        <rect x="560" y="188" width="70" height="12" fill="#e7e5e4" opacity="0.7" />
        <circle cx="420" cy="192" r="8" fill="#78350f" />
      </svg>
      <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-4 pt-8 pb-2 text-xs text-stone-400">
        現場示意圖｜{setting}
      </figcaption>
    </figure>
  );
}
