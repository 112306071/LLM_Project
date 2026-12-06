import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { errorResponse, postHandler } from '@/lib/http';
import { AppError } from '@/lib/errors';

const handler = postHandler(z.object({ n: z.number() }), async ({ n }) => {
  if (n === 1) throw new AppError('RATE_LIMITED', '請稍後', { retryAfterSec: 42 });
  if (n === 2) throw new Error('內部細節不該外洩');
  return { doubled: n * 2 };
});

const post = (body: string) => new Request('http://localhost/api', { method: 'POST', body });

describe('postHandler', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('成功時回傳 JSON', async () => {
    const res = await handler(post('{"n":3}'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ doubled: 6 });
  });

  it('不是 JSON 或格式不符 → 400 BAD_REQUEST', async () => {
    for (const body of ['not json', '{"n":"x"}']) {
      const res = await handler(post(body));
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('BAD_REQUEST');
    }
  });

  it('RATE_LIMITED → 429，附 retryAfterSec 與 Retry-After 標頭', async () => {
    const res = await handler(post('{"n":1}'));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(await res.json()).toEqual({
      error: { code: 'RATE_LIMITED', message: '請稍後', retryAfterSec: 42 },
    });
  });

  it('非預期的錯誤 → 500 INTERNAL，不帶內部訊息', async () => {
    const res = await handler(post('{"n":2}'));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain('INTERNAL');
    expect(text).not.toContain('內部細節');
  });

  it('LLM_INVALID_OUTPUT → 502', () => {
    expect(errorResponse(new AppError('LLM_INVALID_OUTPUT', 'x')).status).toBe(502);
  });
});
