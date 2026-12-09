/** 前端呼叫 /api/hint（SPEC 6.5）。 */
import { postJson, type PostJson } from './api';
import { buildProgress } from './progress';
import { type RetryOptions, withRateLimitRetry } from './retry';
import type { GameData } from './store';

export function requestHint(
  state: Pick<GameData, 'sealed' | 'conversations' | 'unlockedClues' | 'notes'>,
  options: RetryOptions & { post?: PostJson } = {},
): Promise<{ hint: string }> {
  const post = options.post ?? postJson;
  const { unlockedClueIds, questionsBySuspect, presentations } = buildProgress(
    state.conversations,
    state.unlockedClues,
  );
  const body = {
    sealed: state.sealed,
    unlockedClueIds,
    notes: state.notes,
    progress: { questionsBySuspect, presentations },
  };
  return withRateLimitRetry(
    () => post<{ hint: string }>('/api/hint', body, options.signal),
    options,
  );
}
