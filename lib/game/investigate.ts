/** 前端呼叫 /api/investigate（SPEC 6.8）：不呼叫 AI，不會遇到限流，不必倒數重試。 */
import { postJson, type PostJson } from './api';
import type { InvestigationResult } from './store';

export function investigateSpot(
  input: { sealed: string; spotId: string },
  options: { signal?: AbortSignal; post?: PostJson } = {},
): Promise<InvestigationResult> {
  const post = options.post ?? postJson;
  return post<InvestigationResult>('/api/investigate', input, options.signal);
}
