/** 難度星等（1～10，SPEC 6.9）：實心星表示星數，讀屏念「難度 N 星（滿分 10 星）」。 */
export function Stars({ count, className = '' }: { count: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`難度 ${count} 星（滿分 10 星）`}
      title={`難度 ${count} 星（滿分 10 星）`}
      className={`inline-flex items-center gap-1 text-amber-400 ${className}`}
    >
      <span aria-hidden className="tracking-tight">
        {'★'.repeat(count)}
      </span>
      <span aria-hidden className="font-mono text-xs text-stone-400">
        {count}
      </span>
    </span>
  );
}
