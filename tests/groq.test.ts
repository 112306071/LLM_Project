import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  chat,
  chatJson,
  estimateRequestTokens,
  extractJson,
  parseGroqDuration,
  parseRetryAfter,
  resetRateLimitState,
} from '@/lib/ai/groq';
import { AppError } from '@/lib/errors';

const Schema = z.object({ answer: z.string() });

function okResponse(content: string) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function errorResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

async function catchError(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('預期會丟錯');
}

describe('groq', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv('GROQ_API_KEY', 'test-key');
    vi.stubEnv('NODE_ENV', 'production'); // 關掉用量 log
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    resetRateLimitState();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('送出 JSON 模式與推理參數', async () => {
    fetchMock.mockResolvedValueOnce(okResponse('{"answer":"x"}'));
    await chat('big-model', [{ role: 'user', content: 'hi' }], {
      json: true,
      reasoningEffort: 'low',
      temperature: 0.2,
      maxTokens: 300,
    });
    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      model: 'big-model',
      response_format: { type: 'json_object' },
      reasoning_effort: 'low',
      include_reasoning: false,
      temperature: 0.2,
      max_tokens: 300,
    });
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-key');
  });

  it('429 丟出 RATE_LIMITED 並帶 retry-after，不自動重試', async () => {
    fetchMock.mockResolvedValue(
      errorResponse(429, { error: { message: 'rate limit' } }, { 'retry-after': '7' }),
    );
    const error = await catchError(chatJson('m', [{ role: 'user', content: 'q' }], Schema));
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSec).toBe(7);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('其他 HTTP 錯誤丟出 INTERNAL', async () => {
    fetchMock.mockResolvedValue(errorResponse(500, { error: { message: 'boom' } }));
    const error = await catchError(chat('m', [{ role: 'user', content: 'q' }]));
    expect(error.code).toBe('INTERNAL');
  });

  it('第一次不是合法 JSON，重試一次後成功', async () => {
    fetchMock
      .mockResolvedValueOnce(okResponse('這不是 JSON'))
      .mockResolvedValueOnce(okResponse('{"answer":"ok"}'));
    const result = await chatJson('m', [{ role: 'user', content: 'q' }], Schema);
    expect(result.data).toEqual({ answer: 'ok' });
    expect(result.usage).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retryBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(retryBody.messages.at(-1).content).toContain('不是合法的 JSON');
  });

  it('Zod 驗證失敗時把問題告訴模型重試', async () => {
    fetchMock
      .mockResolvedValueOnce(okResponse('{"answer":123}'))
      .mockResolvedValueOnce(okResponse('{"answer":"fixed"}'));
    const result = await chatJson('m', [{ role: 'user', content: 'q' }], Schema);
    expect(result.data.answer).toBe('fixed');
    const retryBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(retryBody.messages.at(-1).content).toContain('answer');
  });

  it('Groq 回 json_validate_failed 時也會重試', async () => {
    fetchMock
      .mockResolvedValueOnce(
        errorResponse(400, { error: { message: 'bad json', code: 'json_validate_failed' } }),
      )
      .mockResolvedValueOnce(okResponse('{"answer":"ok"}'));
    const result = await chatJson('m', [{ role: 'user', content: 'q' }], Schema);
    expect(result.data.answer).toBe('ok');
  });

  it('連續兩次格式錯誤丟出 LLM_INVALID_OUTPUT，且只呼叫 2 次', async () => {
    fetchMock.mockImplementation(async () => okResponse('{"wrong":true}'));
    const error = await catchError(chatJson('m', [{ role: 'user', content: 'q' }], Schema));
    expect(error.code).toBe('LLM_INVALID_OUTPUT');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('缺少 GROQ_API_KEY 時丟出設定錯誤', async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    await expect(chat('m', [{ role: 'user', content: 'q' }])).rejects.toThrow(/GROQ_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('extractJson', () => {
  it('接受純 JSON 與 ```json 區塊', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});

describe('parseRetryAfter', () => {
  it('解析秒數，缺少時用預設值', () => {
    expect(parseRetryAfter('12')).toBe(12);
    expect(parseRetryAfter('2.4')).toBe(3);
    expect(parseRetryAfter(null)).toBe(30);
    expect(parseRetryAfter('garbage')).toBe(30);
  });
});

describe('parseGroqDuration / estimateRequestTokens', () => {
  it('解析 Groq 的時間格式', () => {
    expect(parseGroqDuration('7.66s')).toBe(7660);
    expect(parseGroqDuration('1m2.5s')).toBe(62_500);
    expect(parseGroqDuration('250ms')).toBe(250);
    expect(parseGroqDuration('2m')).toBe(120_000);
    expect(parseGroqDuration(null)).toBeNull();
    expect(parseGroqDuration('soon')).toBeNull();
  });

  it('估算時把 max_tokens 全額算進去', () => {
    expect(estimateRequestTokens([{ role: 'user', content: '一二三' }], 1000)).toBe(1003);
  });
});

describe('Gemini provider', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', 'gemini-key');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    resetRateLimitState();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('送到 Gemini 端點，不帶 Groq 專用參數，max_tokens 放寬 2 倍', async () => {
    fetchMock.mockResolvedValueOnce(okResponse('{"answer":"x"}'));
    const result = await chat('gemini-model', [{ role: 'user', content: 'hi' }], {
      provider: 'gemini',
      reasoningEffort: 'low',
      maxTokens: 500,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('generativelanguage.googleapis.com');
    const body = JSON.parse(String(init?.body));
    expect(body.reasoning_effort).toBe('low');
    expect(body).not.toHaveProperty('include_reasoning');
    expect(body.max_tokens).toBe(1000);
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer gemini-key');
    expect(result.usage.provider).toBe('gemini');
  });

  it('解析外層包陣列的 429 錯誤', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([{ error: { code: 429, message: 'quota exceeded' } }]), {
        status: 429,
      }),
    );
    const error = await catchError(
      chat('m', [{ role: 'user', content: 'q' }], { provider: 'gemini' }),
    );
    expect(error.code).toBe('RATE_LIMITED');
    expect((error.cause as Error).message).toBe('quota exceeded');
  });

  it('503 過載轉成 RATE_LIMITED，建議 15 秒後再試', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }));
    const error = await catchError(
      chat('m', [{ role: 'user', content: 'q' }], { provider: 'gemini' }),
    );
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSec).toBe(15);
  });
});
