/** 前端呼叫 /api/accuse（SPEC 6.6），遇到每分鐘限流時倒數重試。 */
import type { AccuseProgress, AccuseResult } from '@/lib/case/types';
import { postJson, type PostJson } from './api';
import { type RetryOptions, withRateLimitRetry } from './retry';

export interface AccuseInput {
  sealed: string;
  culpritId: string;
  evidenceClueId?: string;
  motive?: string;
  method?: string;
  /** 困難版必填：共犯的 id，或 NO_ACCOMPLICE（認為沒有共犯） */
  accompliceId?: string;
  stats: { questionsLeft: number; hintsUsed: number };
  progress: AccuseProgress;
}

export function submitAccusation(
  input: AccuseInput,
  options: RetryOptions & { post?: PostJson } = {},
): Promise<AccuseResult> {
  const post = options.post ?? postJson;
  return withRateLimitRetry(
    () => post<AccuseResult>('/api/accuse', input, options.signal),
    options,
  );
}
