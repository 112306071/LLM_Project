/**
 * 前端向 /api/image 要嫌疑人頭像。和現場圖一樣，同一位嫌疑人在這次瀏覽中只要一次
 * （失敗也不重發）；現場圖優先，頭像等現場圖的請求結束才開始畫，一次最多畫兩張。
 */
import { postJson, type PostJson } from './api';

export const PORTRAIT_CONCURRENCY = 2;
/** 頭像縮成的邊長（px）；畫面上最大顯示約 80px，兩倍解析度就夠 */
export const PORTRAIT_SIZE = 256;

const requests = new Map<string, Promise<string | null>>();

export function requestPortrait(
  caseId: string,
  suspectId: string,
  sealed: string,
  post: PostJson = postJson,
): Promise<string | null> {
  const key = `${caseId}:${suspectId}`;
  let pending = requests.get(key);
  if (!pending) {
    pending = post<{ image: string | null }>('/api/image', { sealed, kind: 'portrait', suspectId })
      .then(({ image }) => image)
      .catch(() => null);
    requests.set(key, pending);
  }
  return pending;
}

/** 依序處理，同時最多 limit 個。 */
export async function forEachLimited<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

/** 測試用：清掉請求紀錄 */
export function resetPortraitRequests(): void {
  requests.clear();
}
