import type { z } from 'zod';
import { AppError, type ErrorCode } from '@/lib/errors';

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  INVALID_SEALED: 400,
  RATE_LIMITED: 429,
  LLM_INVALID_OUTPUT: 502,
  INTERNAL: 500,
};

export interface ErrorBody {
  error: { code: ErrorCode; message: string; retryAfterSec?: number };
}

/** 把錯誤轉成 SPEC 第 6 節的格式。非 AppError 一律回 INTERNAL，不把內部訊息送到前端。 */
export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    if (error.code === 'INTERNAL' || error.code === 'LLM_INVALID_OUTPUT') {
      console.error(`[api] ${error.code}：${error.message}`, error.cause ?? '');
    }
    const body: ErrorBody = { error: { code: error.code, message: error.message } };
    const headers = new Headers();
    if (error.code === 'RATE_LIMITED' && error.retryAfterSec !== undefined) {
      body.error.retryAfterSec = error.retryAfterSec;
      headers.set('Retry-After', String(error.retryAfterSec));
    }
    return Response.json(body, { status: STATUS[error.code], headers });
  }
  console.error('[api] 未預期的錯誤', error);
  const body: ErrorBody = { error: { code: 'INTERNAL', message: '伺服器發生錯誤，請再試一次' } };
  return Response.json(body, { status: 500 });
}

/** 讀取並驗證 JSON 請求內容；不合格丟 BAD_REQUEST。 */
export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError('BAD_REQUEST', '請求內容不是合法的 JSON');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || '(根)'}：${i.message}`)
      .join('；');
    throw new AppError('BAD_REQUEST', `請求內容格式不符（${detail}）`);
  }
  return parsed.data;
}

/** 包裝 POST handler：驗證輸入、統一錯誤格式。 */
export function postHandler<T>(
  schema: z.ZodType<T>,
  handler: (body: T) => Promise<unknown>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      const body = await readBody(request, schema);
      return Response.json(await handler(body));
    } catch (error) {
      return errorResponse(error);
    }
  };
}
