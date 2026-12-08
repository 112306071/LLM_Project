/**
 * 前端依序呼叫劇本管線（SPEC 6.2）：outline → suspects（重複到 done）→ clues → verify，最多 3 次嘗試。
 * 每分鐘限流（retryAfterSec ≤ 60）時倒數後重試同一步，每步最多 5 次；
 * 每日額度用完（> 60 秒）就停止，請玩家改選精選案件。
 */
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import type { Difficulty, PublicCase } from '@/lib/case/types';
import { ApiError, isAbortError, postJson, type PostJson } from './api';

export const MAX_ATTEMPTS = 3;
export const MAX_WAITS_PER_STEP = 5;
/** 超過這個秒數視為每日額度用完（SPEC 附錄 A） */
export const MAX_COUNTDOWN_SEC = 60;

export type GenStep = 'outline' | 'suspects' | 'clues' | 'verify';

export interface GenProgress {
  attempt: number;
  step: GenStep;
  suspectsDone: number;
  suspectsTotal: number;
  /** 正在倒數等待每分鐘額度時的剩餘秒數；沒在等時為 null */
  waitSec: number | null;
}

export type StopReason = 'quota' | 'failed' | 'busy' | 'cancelled' | 'error';

/** 生成停止的原因，畫面依此顯示對應提示。 */
export class GenerationStopped extends Error {
  readonly reason: StopReason;
  constructor(reason: StopReason, message: string) {
    super(message);
    this.name = 'GenerationStopped';
    this.reason = reason;
  }
}

export interface GeneratedCase {
  sealed: string;
  publicCase: PublicCase;
}

export interface GenerateOptions {
  difficulty: Difficulty;
  onProgress: (progress: GenProgress) => void;
  signal?: AbortSignal;
  post?: PostJson;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

interface DraftResponse {
  draftSealed: string;
}
interface SuspectsResponse extends DraftResponse {
  done: boolean;
}
type VerifyResponse =
  { passed: true; sealed: string; publicCase: PublicCase } | { passed: false; feedback: string[] };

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

export async function generateCase(options: GenerateOptions): Promise<GeneratedCase> {
  const { difficulty, onProgress, signal } = options;
  const post = options.post ?? postJson;
  const sleep = options.sleep ?? sleepFor;
  const progress: GenProgress = {
    attempt: 1,
    step: 'outline',
    suspectsDone: 0,
    suspectsTotal: DIFFICULTY_CONFIG[difficulty].suspectCount,
    waitSec: null,
  };
  const report = (patch: Partial<GenProgress>) => {
    Object.assign(progress, patch);
    onProgress({ ...progress });
  };

  /** 執行一步；遇到每分鐘限流就倒數後重試同一步。 */
  async function step<T>(name: GenStep, body: unknown, url: string): Promise<T> {
    report({ step: name, waitSec: null });
    for (let waits = 0; ; waits++) {
      if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
      try {
        return await post<T>(url, body, signal);
      } catch (error) {
        if (signal?.aborted || isAbortError(error)) throw error;
        if (!(error instanceof ApiError) || error.code !== 'RATE_LIMITED') throw error;
        const seconds = Math.ceil(error.retryAfterSec ?? 30);
        if (seconds > MAX_COUNTDOWN_SEC) {
          throw new GenerationStopped('quota', 'AI 今日額度用完了，請改選精選案件');
        }
        if (waits >= MAX_WAITS_PER_STEP) {
          throw new GenerationStopped('busy', 'AI 一直很忙，請稍後再試，或改選精選案件');
        }
        for (let left = seconds; left > 0; left--) {
          report({ waitSec: left });
          await sleep(1000, signal);
        }
        report({ waitSec: null });
      }
    }
  }

  async function attemptOnce(feedback: string[] | undefined): Promise<VerifyResponse> {
    let { draftSealed } = await step<DraftResponse>(
      'outline',
      { difficulty, feedback },
      '/api/case/outline',
    );
    report({ suspectsDone: 0 });
    for (let done = false; !done;) {
      const result = await step<SuspectsResponse>(
        'suspects',
        { draftSealed },
        '/api/case/suspects',
      );
      draftSealed = result.draftSealed;
      done = result.done;
      report({ suspectsDone: Math.min(progress.suspectsDone + 1, progress.suspectsTotal) });
    }
    ({ draftSealed } = await step<DraftResponse>('clues', { draftSealed }, '/api/case/clues'));
    return step<VerifyResponse>('verify', { draftSealed }, '/api/case/verify');
  }

  try {
    let feedback: string[] | undefined;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      report({ attempt, suspectsDone: 0 });
      try {
        const result = await attemptOnce(feedback);
        if (result.passed) return { sealed: result.sealed, publicCase: result.publicCase };
        feedback = result.feedback;
      } catch (error) {
        // AI 連續兩次輸出格式不對：算一次失敗的嘗試，換一份新大綱
        if (error instanceof ApiError && error.code === 'LLM_INVALID_OUTPUT') {
          feedback = undefined;
          continue;
        }
        throw error;
      }
    }
    throw new GenerationStopped(
      'failed',
      `試了 ${MAX_ATTEMPTS} 次都沒有生成出合格的案件，請再試一次或改選精選案件`,
    );
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw new GenerationStopped('cancelled', '已取消生成');
    }
    if (error instanceof GenerationStopped) throw error;
    const message = error instanceof ApiError ? error.message : '生成時發生錯誤，請再試一次';
    throw new GenerationStopped('error', message);
  }
}
