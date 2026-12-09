/**
 * 前端向 /api/image 要現場圖。同一個案件在這次瀏覽中只發一次請求（失敗也不重發，
 * 避免撞到生圖服務的限制）；同時有多處在等時共用同一個請求。
 */
import { postJson, type PostJson } from './api';

const requests = new Map<string, Promise<string | null>>();

export function requestSceneImage(
  caseId: string,
  sealed: string,
  post: PostJson = postJson,
): Promise<string | null> {
  let pending = requests.get(caseId);
  if (!pending) {
    pending = post<{ image: string | null }>('/api/image', { sealed, kind: 'scene' })
      .then(({ image }) => image)
      .catch(() => null);
    requests.set(caseId, pending);
  }
  return pending;
}

/** 測試用：清掉請求紀錄 */
export function resetSceneImageRequests(): void {
  requests.clear();
}
