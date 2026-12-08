import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  DAILY_LIMIT_MIN_RETRY_SEC,
  isDailyQuotaMessage,
  parseRetryDelayFromBody,
  resetRateLimitState,
} from '@/lib/ai/groq';
import { activeModels, llmJson, providerOrder, resetRelayState } from '@/lib/ai/llm';
import { PROVIDERS, setDefaultProvider } from '@/lib/ai/providers';
import { AppError } from '@/lib/errors';

const Schema = z.object({ answer: z.string() });
const messages = [{ role: 'user' as const, content: 'q' }];

function ok(content = '{"answer":"x"}') {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
    { status: 200 },
  );
}

function tooMany(body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status: 429, headers });
}

const groqDaily = () =>
  tooMany(
    {
      error: {
        message:
          'Rate limit reached for model on tokens per day (TPD): Limit 200000, Used 199964. Please try again in 7m12s.',
      },
    },
    { 'retry-after': '432' },
  );
const groqPerMinute = () =>
  tooMany({ error: { message: 'tokens per minute (TPM): Limit 8000' } }, { 'retry-after': '12' });
const geminiDaily = () =>
  tooMany([
    {
      error: {
        message: 'You exceeded your current quota.',
        details: [
          { quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' },
          { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' },
        ],
      },
    },
  ]);

async function catchError(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('預期會丟錯');
}

describe('每日額度的判斷（groq.ts）', () => {
  it('辨認 Groq 與 Gemini 的每日額度訊息', () => {
    expect(isDailyQuotaMessage('Limit on tokens per day (TPD)')).toBe(true);
    expect(isDailyQuotaMessage('requests per day (RPD)')).toBe(true);
    expect(isDailyQuotaMessage('"quotaId":"GenerateRequestsPerDayPerProjectPerModel"')).toBe(true);
    expect(isDailyQuotaMessage('tokens per minute (TPM): Limit 8000')).toBe(false);
  });

  it('從 Gemini 錯誤內容讀 retryDelay', () => {
    expect(parseRetryDelayFromBody('{"retryDelay": "37s"}')).toBe(37);
    expect(parseRetryDelayFromBody('{"retryDelay":"2.5s"}')).toBe(3);
    expect(parseRetryDelayFromBody('{}')).toBeNull();
  });
});

describe('Groq → Gemini 接力（llm.ts）', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const calledUrls = () => fetchMock.mock.calls.map(([url]) => String(url));
  const calledModels = () =>
    fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model as string);

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('GROQ_API_KEY', 'groq-key');
    vi.stubEnv('GROQ_MODEL_BIG', 'groq-big');
    vi.stubEnv('GROQ_MODEL_SMALL', 'groq-small');
    vi.stubEnv('GEMINI_API_KEY', 'gemini-key');
    vi.stubEnv('GEMINI_MODEL_BIG', 'gemini-big');
    vi.stubEnv('GEMINI_MODEL_SMALL', 'gemini-small');
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('LLM_PROVIDER', '');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    resetRateLimitState();
    resetRelayState();
    setDefaultProvider('groq');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const useOpenAi = () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-key');
    vi.stubEnv('OPENAI_MODEL_BIG', 'openai-big');
    vi.stubEnv('OPENAI_MODEL_SMALL', 'openai-small');
  };
  const sentBodies = () =>
    fetchMock.mock.calls.map(
      ([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>,
    );

  it('有設定 OpenAI 時排在最後接力；LLM_PROVIDER=openai 時改排第一', () => {
    useOpenAi();
    expect(providerOrder()).toEqual(['groq', 'gemini', 'openai']);
    setDefaultProvider(null);
    vi.stubEnv('LLM_PROVIDER', 'openai');
    expect(providerOrder()).toEqual(['openai', 'groq', 'gemini']);
  });

  it('OpenAI 用 max_completion_tokens，不送 max_tokens', async () => {
    useOpenAi();
    setDefaultProvider('openai');
    fetchMock.mockResolvedValueOnce(ok());
    await llmJson('big', messages, Schema, { maxTokens: 1000 });
    expect(calledUrls()).toEqual([PROVIDERS.openai.url]);
    expect(sentBodies()[0]).toMatchObject({ model: 'openai-big', max_completion_tokens: 2000 });
    expect(sentBodies()[0]).not.toHaveProperty('max_tokens');
    expect(sentBodies()[0]).not.toHaveProperty('temperature');
  });

  it('OpenAI 預付額度用完（insufficient_quota）視為每日額度，換下一家', async () => {
    useOpenAi();
    setDefaultProvider('openai');
    fetchMock
      .mockResolvedValueOnce(tooMany({ error: { message: 'quota', code: 'insufficient_quota' } }))
      .mockResolvedValueOnce(ok());
    await llmJson('big', messages, Schema);
    expect(calledUrls()).toEqual([PROVIDERS.openai.url, PROVIDERS.groq.url]);
  });

  it('正常時只用 Groq', async () => {
    fetchMock.mockResolvedValueOnce(ok());
    const { data } = await llmJson('big', messages, Schema);
    expect(data.answer).toBe('x');
    expect(calledUrls()).toEqual([PROVIDERS.groq.url]);
    expect(calledModels()).toEqual(['groq-big']);
  });

  it('Groq 每日額度用完時改用 Gemini 的同級模型，之後的呼叫直接跳過 Groq', async () => {
    fetchMock.mockResolvedValueOnce(groqDaily()).mockResolvedValueOnce(ok());
    await llmJson('small', messages, Schema);
    expect(calledUrls()).toEqual([PROVIDERS.groq.url, PROVIDERS.gemini.url]);
    expect(calledModels()).toEqual(['groq-small', 'gemini-small']);
    expect(activeModels()).toEqual({ big: 'gemini-big', small: 'gemini-small' });

    fetchMock.mockResolvedValueOnce(ok());
    await llmJson('big', messages, Schema);
    expect(calledUrls().at(-1)).toBe(PROVIDERS.gemini.url);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('每分鐘限流不接力，直接丟 RATE_LIMITED 讓前端倒數', async () => {
    fetchMock.mockResolvedValueOnce(groqPerMinute());
    const error = await catchError(llmJson('big', messages, Schema));
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSec).toBe(12);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('請求逾時當成服務忙碌：RATE_LIMITED 15 秒，不接力', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    const error = await catchError(llmJson('big', messages, Schema));
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSec).toBe(15);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('兩邊都用完時丟 RATE_LIMITED，retryAfterSec 超過 60 秒', async () => {
    fetchMock.mockResolvedValueOnce(groqDaily()).mockResolvedValueOnce(geminiDaily());
    const error = await catchError(llmJson('big', messages, Schema));
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSec).toBeGreaterThan(60);
    expect(error.message).toContain('精選案件');

    // 之後的呼叫不再打 API
    const again = await catchError(llmJson('big', messages, Schema));
    expect(again.code).toBe('RATE_LIMITED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('Gemini 的每日額度即使 retryDelay 很短，也會視為每日額度', async () => {
    setDefaultProvider('gemini');
    fetchMock.mockResolvedValueOnce(geminiDaily()).mockResolvedValueOnce(ok());
    await llmJson('big', messages, Schema);
    expect(calledUrls()).toEqual([PROVIDERS.gemini.url, PROVIDERS.groq.url]);
  });

  it('沒有設定 Gemini 時不接力', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    expect(providerOrder()).toEqual(['groq']);
    fetchMock.mockResolvedValueOnce(groqDaily());
    const error = await catchError(llmJson('big', messages, Schema));
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSec).toBeGreaterThanOrEqual(DAILY_LIMIT_MIN_RETRY_SEC);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('其他錯誤（例如格式不符）不接力', async () => {
    fetchMock.mockImplementation(async () => ok('{"wrong":1}'));
    const error = await catchError(llmJson('big', messages, Schema));
    expect(error.code).toBe('LLM_INVALID_OUTPUT');
    expect(calledUrls().every((u) => u === PROVIDERS.groq.url)).toBe(true);
  });
});
