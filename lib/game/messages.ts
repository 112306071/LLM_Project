/** 把 AI 請求的錯誤轉成給玩家看的話。 */
import { ApiError } from './api';
import { RateLimitStop } from './retry';

export function friendlyError(error: unknown): string {
  if (error instanceof RateLimitStop) {
    return error.reason === 'quota'
      ? 'AI 今日額度用完了。進度已經保存，之後可以回來繼續這一局。'
      : 'AI 一直很忙，請稍後再試一次。';
  }
  if (error instanceof ApiError && error.code === 'INVALID_SEALED') {
    return '這一局的存檔已經無法讀取（伺服器設定可能變更了），請回首頁開始新的一局。';
  }
  if (error instanceof ApiError) return error.message;
  return '發生錯誤，請再試一次。';
}
