export type ErrorCode =
  'BAD_REQUEST' | 'INVALID_SEALED' | 'RATE_LIMITED' | 'LLM_INVALID_OUTPUT' | 'INTERNAL';

/** API 可回傳給前端的錯誤（見 SPEC 第 6 節）。 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly retryAfterSec?: number;

  constructor(
    code: ErrorCode,
    message: string,
    options?: { retryAfterSec?: number; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'AppError';
    this.code = code;
    this.retryAfterSec = options?.retryAfterSec;
  }
}
