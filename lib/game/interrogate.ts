/** 前端呼叫 /api/interrogate（SPEC 6.4），遇到每分鐘限流時倒數重試。 */
import type { PublicClue } from '@/lib/case/types';
import { postJson, type PostJson } from './api';
import { type RetryOptions, withRateLimitRetry } from './retry';
import type { ChatMessage } from './store';

/** 後端只看最近 6 輪，前端也只送這麼多，省流量。 */
export const HISTORY_MESSAGES_SENT = 12;

export interface AskInput {
  sealed: string;
  suspectId: string;
  /** 這位嫌疑人的完整對話紀錄 */
  history: ChatMessage[];
  question: string;
  presentedClueId?: string;
  unlockedClueIds: string[];
}

export interface InterrogateResponse {
  reply: string;
  unlockedClues: PublicClue[];
  brokeLie: boolean;
}

/** 之前拿給他看過的證物（從完整紀錄算，送出的 history 會截斷）；後端用來判斷共犯是否動搖 */
export function presentedClueIds(history: ChatMessage[]): string[] {
  const ids = history.flatMap((m) =>
    m.role === 'player' && m.presentedClueId ? [m.presentedClueId] : [],
  );
  return [...new Set(ids)];
}

export function askSuspect(
  input: AskInput,
  options: RetryOptions & { post?: PostJson } = {},
): Promise<InterrogateResponse> {
  const post = options.post ?? postJson;
  const body = {
    ...input,
    history: input.history.slice(-HISTORY_MESSAGES_SENT),
    presentedClueIds: presentedClueIds(input.history),
  };
  return withRateLimitRetry(
    () => post<InterrogateResponse>('/api/interrogate', body, options.signal),
    options,
  );
}
