/**
 * 前端遇到每分鐘限流的共用處理（SPEC 附錄 A、CLAUDE.md 規則 6）：
 * retryAfterSec ≤ 60 時倒數後重試同一步，每步最多 5 次；超過 60 秒視為今日額度用完。
 */
import { ApiError, isAbortError } from './api';

export const MAX_WAITS_PER_STEP = 5;
/** 超過這個秒數視為每日額度用完 */
export const MAX_COUNTDOWN_SEC = 60;

export type RateLimitStopReason = 'quota' | 'busy';

/** 不再倒數重試的原因：額度用完，或已經重試太多次。 */
export class RateLimitStop extends Error {
  readonly reason: RateLimitStopReason;
  constructor(reason: RateLimitStopReason) {
    super(reason === 'quota' ? 'AI 今日額度用完了' : 'AI 一直很忙，請稍後再試');
    this.name = 'RateLimitStop';
    this.reason = reason;
  }
}

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

export function sleepFor(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('已取消', 'AbortError'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('已取消', 'AbortError'));
      },
      { once: true },
    );
  });
}

export interface RetryOptions {
  signal?: AbortSignal;
  sleep?: Sleep;
  /** 倒數中每秒回報剩餘秒數；倒數結束回報 null */
  onWait?: (secondsLeft: number | null) => void;
}

export async function withRateLimitRetry<T>(
  call: () => Promise<T>,
  { signal, sleep = sleepFor, onWait }: RetryOptions = {},
): Promise<T> {
  for (let waits = 0; ; waits++) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    try {
      return await call();
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) throw error;
      if (!(error instanceof ApiError) || error.code !== 'RATE_LIMITED') throw error;
      const seconds = Math.ceil(error.retryAfterSec ?? 30);
      if (seconds > MAX_COUNTDOWN_SEC) throw new RateLimitStop('quota');
      if (waits >= MAX_WAITS_PER_STEP) throw new RateLimitStop('busy');
      for (let left = seconds; left > 0; left--) {
        onWait?.(left);
        await sleep(1000, signal);
      }
      onWait?.(null);
    }
  }
}
