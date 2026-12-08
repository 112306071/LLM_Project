/** 前端呼叫自家 API 的小工具：統一處理錯誤格式（SPEC 第 6 節）。 */

export type ApiErrorCode =
  'BAD_REQUEST' | 'INVALID_SEALED' | 'RATE_LIMITED' | 'LLM_INVALID_OUTPUT' | 'INTERNAL' | 'NETWORK';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly retryAfterSec?: number;

  constructor(code: ApiErrorCode, message: string, retryAfterSec?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

export type PostJson = <T>(url: string, body: unknown, signal?: AbortSignal) => Promise<T>;

interface ErrorBody {
  error?: { code?: string; message?: string; retryAfterSec?: number };
}

const KNOWN_CODES: readonly string[] = [
  'BAD_REQUEST',
  'INVALID_SEALED',
  'RATE_LIMITED',
  'LLM_INVALID_OUTPUT',
  'INTERNAL',
];

function toApiError(status: number, body: unknown): ApiError {
  const error = (body as ErrorBody | null)?.error;
  const code = KNOWN_CODES.includes(error?.code ?? '') ? (error?.code as ApiErrorCode) : 'INTERNAL';
  const message = error?.message || `伺服器發生錯誤（HTTP ${status}），請再試一次`;
  return new ApiError(code, message, error?.retryAfterSec);
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export const postJson: PostJson = async <T>(url: string, body: unknown, signal?: AbortSignal) => {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError('NETWORK', '連不上伺服器，請檢查網路後再試');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw toApiError(response.status, data);
  return data as T;
};
