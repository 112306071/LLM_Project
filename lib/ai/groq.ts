import type { z } from 'zod';
import { requireEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { getDefaultProvider, PROVIDERS, type Provider } from './providers';

const DEFAULT_RETRY_AFTER_SEC = 30;
/** 服務暫時過載（HTTP 503）時建議的等待秒數 */
const OVERLOADED_RETRY_AFTER_SEC = 15;

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  /** 只對支援推理的模型（例如 gpt-oss）有效。推理 tokens 也算進每分鐘額度。 */
  reasoningEffort?: 'low' | 'medium' | 'high';
  /** 是否要求 JSON 物件輸出（response_format: json_object）。 */
  json?: boolean;
  /** 記錄用的標籤，例如 'outline'、'suspect:butler'。 */
  label?: string;
  /** 使用哪個服務；預設為 getDefaultProvider()。 */
  provider?: Provider;
}

export interface LlmUsage {
  label: string;
  provider: Provider;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatResult {
  content: string;
  usage: LlmUsage;
}

type UsageListener = (usage: LlmUsage) => void;
const usageListeners = new Set<UsageListener>();

/** 訂閱每次呼叫的 token 用量（CLI 用來加總）。回傳取消訂閱的函式。 */
export function onLlmUsage(listener: UsageListener): () => void {
  usageListeners.add(listener);
  return () => usageListeners.delete(listener);
}

function reportUsage(usage: LlmUsage) {
  if (process.env.NODE_ENV !== 'production') {
    console.info(
      `[${usage.provider}] ${usage.label} (${usage.model}) prompt=${usage.promptTokens} completion=${usage.completionTokens} total=${usage.totalTokens}`,
    );
  }
  for (const listener of usageListeners) listener(usage);
}

/** 解析 retry-after（秒數或 HTTP 日期）。 */
export function parseRetryAfter(header: string | null): number {
  if (!header) return DEFAULT_RETRY_AFTER_SEC;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(1, Math.ceil((date - Date.now()) / 1000));
  return DEFAULT_RETRY_AFTER_SEC;
}

interface GroqErrorBody {
  error?: { message?: string; code?: string; type?: string };
}

/** 讀錯誤內容；Gemini 的錯誤外面會多包一層陣列。raw 是原始文字（判斷額度種類用）。 */
async function readErrorBody(response: Response): Promise<GroqErrorBody & { raw: string }> {
  const raw = await response.text().catch(() => '');
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 不是 JSON 就只保留原始文字
  }
  const body = Array.isArray(parsed) ? parsed[0] : parsed;
  return { ...(body && typeof body === 'object' ? (body as GroqErrorBody) : {}), raw };
}

/** 每日額度用完時，至少回報這麼多秒，讓 lib/ai/llm.ts 判定為「每日額度」並接力。 */
export const DAILY_LIMIT_MIN_RETRY_SEC = 300;

/**
 * 從 429 的錯誤內容判斷是不是「每日」額度用完。
 * Groq：「tokens per day (TPD)」「requests per day (RPD)」；Gemini：quotaId 含「PerDay」。
 */
export function isDailyQuotaMessage(raw: string): boolean {
  // OpenAI 預付額度用完時回 insufficient_quota，同樣要換下一家
  return /per ?day|\bTPD\b|\bRPD\b|insufficient_quota/i.test(raw);
}

/** Gemini 不一定給 retry-after 標頭，改從錯誤內容的 RetryInfo.retryDelay（例："37s"）讀。 */
export function parseRetryDelayFromBody(raw: string): number | null {
  const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(raw);
  return match ? Math.ceil(Number(match[1])) : null;
}

interface GroqResponseBody {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

// ---------------------------------------------------------------------------
// 每分鐘 token 額度的節流（送出前等待，不是 429 之後重試）
// ---------------------------------------------------------------------------

/** 送出前最多等待多久；需要等更久就直接送出，交給 429 → RATE_LIMITED 處理。 */
const MAX_PACING_WAIT_MS = 60_000;

interface RateLimitState {
  limitTokens: number;
  remainingTokens: number;
  /** 額度完全恢復的時間點（epoch ms） */
  resetAt: number;
  observedAt: number;
}
const rateLimitState = new Map<string, RateLimitState>();

/** 解析 Groq 的時間格式，例：'7.66s'、'1m2.5s'、'250ms'。 */
export function parseGroqDuration(value: string | null): number | null {
  if (!value) return null;
  const match = /^(?:(\d+(?:\.\d+)?)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/.exec(
    value.trim(),
  );
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  return Number(match[1] ?? 0) * 60_000 + Number(match[2] ?? 0) * 1000 + Number(match[3] ?? 0);
}

/**
 * 記錄回應標頭裡的額度狀態。標頭的 remaining 不一定已扣掉這次的輸出，
 * 所以保守地再扣一次 completion tokens。429 時不記錄（retry-after 已足夠）。
 */
function recordRateLimit(key: string, headers: Headers, completionTokens = 0) {
  const limit = Number(headers.get('x-ratelimit-limit-tokens'));
  const remaining = Number(headers.get('x-ratelimit-remaining-tokens'));
  const resetMs = parseGroqDuration(headers.get('x-ratelimit-reset-tokens'));
  if (!Number.isFinite(limit) || !Number.isFinite(remaining) || limit <= 0 || resetMs === null) {
    return;
  }
  const now = Date.now();
  rateLimitState.set(key, {
    limitTokens: limit,
    remainingTokens: Math.max(0, remaining - completionTokens),
    resetAt: now + resetMs,
    observedAt: now,
  });
}

/**
 * 粗估一次請求在 Groq 會被計入的 tokens：中文約 1 字 1 token，再加上完整的 max_tokens
 * （Groq 判斷每分鐘額度時會把 max_tokens 全額算進「Requested」）。
 */
export function estimateRequestTokens(messages: LlmMessage[], maxTokens: number): number {
  const chars = messages.reduce((sum, m) => sum + m.content.length, 0);
  return chars + maxTokens;
}

/** 額度以「每分鐘 limit」的速度持續恢復；估計不足時等到夠用為止（上限 MAX_PACING_WAIT_MS）。 */
async function waitForTokenBudget(key: string, needed: number) {
  const state = rateLimitState.get(key);
  if (!state) return;
  const now = Date.now();
  if (now >= state.resetAt) return;
  const refillPerMs = state.limitTokens / 60_000;
  const available = Math.min(
    state.limitTokens,
    state.remainingTokens + (now - state.observedAt) * refillPerMs,
  );
  const target = Math.min(needed, state.limitTokens);
  if (available >= target) return;
  const waitMs = Math.min(state.resetAt - now, Math.ceil((target - available) / refillPerMs));
  if (waitMs > MAX_PACING_WAIT_MS) return;
  if (process.env.NODE_ENV !== 'production') {
    console.info(`[llm] 等待 ${(waitMs / 1000).toFixed(1)} 秒讓每分鐘額度恢復（${key}）`);
  }
  await new Promise((resolve) => setTimeout(resolve, waitMs + 200));
}

/** 測試用：清除記錄的額度狀態。 */
export function resetRateLimitState() {
  rateLimitState.clear();
}

/** JSON 模式下模型輸出的不是合法 JSON（Groq 回 400 json_validate_failed）。 */
class InvalidJsonOutput extends Error {}

/** 呼叫 chat completions（Groq 或 Gemini）。429／503 丟 RATE_LIMITED，不自動重試。 */
export async function chat(
  model: string,
  messages: LlmMessage[],
  opts: ChatOptions = {},
): Promise<ChatResult> {
  const provider = opts.provider ?? getDefaultProvider();
  const config = PROVIDERS[provider];
  const apiKey = requireEnv(config.keyEnv);
  const maxTokens = Math.round((opts.maxTokens ?? 1024) * config.maxTokensScale);
  const body: Record<string, unknown> = {
    model,
    messages,
    [config.maxTokensParam]: maxTokens,
  };
  if (config.supportsTemperature) body.temperature = opts.temperature ?? 0.7;
  if (opts.json) body.response_format = { type: 'json_object' };
  if (opts.reasoningEffort) {
    body.reasoning_effort = opts.reasoningEffort;
    if (config.supportsIncludeReasoning) body.include_reasoning = false;
  }

  const rateKey = `${provider}:${model}`;
  await waitForTokenBudget(rateKey, estimateRequestTokens(messages, maxTokens));

  let response: Response;
  try {
    response = await fetch(config.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
  } catch (cause) {
    // 逾時多半是服務端排隊太久，跟 503 一樣當成「忙碌，稍後重試」
    if (cause instanceof Error && cause.name === 'TimeoutError') {
      if (process.env.NODE_ENV !== 'production') {
        console.info(
          `[${provider}] ${opts.label ?? 'chat'} 逾時（${config.requestTimeoutMs / 1000} 秒沒有回應）`,
        );
      }
      throw new AppError(
        'RATE_LIMITED',
        `AI 服務回應逾時，請 ${OVERLOADED_RETRY_AFTER_SEC} 秒後再試`,
        {
          retryAfterSec: OVERLOADED_RETRY_AFTER_SEC,
          cause,
        },
      );
    }
    throw new AppError('INTERNAL', '無法連線到 AI 服務', { cause });
  }

  if (response.status === 503) {
    throw new AppError('RATE_LIMITED', `AI 服務忙碌，請 ${OVERLOADED_RETRY_AFTER_SEC} 秒後再試`, {
      retryAfterSec: OVERLOADED_RETRY_AFTER_SEC,
      cause: new Error(`${provider} 503 overloaded`),
    });
  }

  if (response.status === 429) {
    const errorBody = await readErrorBody(response);
    const header = response.headers.get('retry-after');
    let retryAfterSec = header
      ? parseRetryAfter(header)
      : (parseRetryDelayFromBody(errorBody.raw) ?? parseRetryAfter(null));
    const daily = isDailyQuotaMessage(errorBody.raw);
    if (daily) retryAfterSec = Math.max(retryAfterSec, DAILY_LIMIT_MIN_RETRY_SEC);
    if (process.env.NODE_ENV !== 'production') {
      console.info(
        `[${provider}] 429${daily ? '（每日額度）' : ''}：${errorBody.error?.message ?? '(no message)'}`,
      );
    }
    throw new AppError('RATE_LIMITED', `AI 休息中，請 ${retryAfterSec} 秒後再試`, {
      retryAfterSec,
      cause: new Error(errorBody.error?.message ?? 'rate limited'),
    });
  }

  if (!response.ok) {
    const errorBody = await readErrorBody(response);
    const message = errorBody.error?.message ?? response.statusText;
    if (response.status === 400 && errorBody.error?.code === 'json_validate_failed') {
      if (process.env.NODE_ENV !== 'production') {
        console.info(`[${provider}] ${opts.label ?? 'chat'} 輸出不是合法 JSON：${message}`);
      }
      throw new InvalidJsonOutput(message);
    }
    throw new AppError('INTERNAL', `AI 服務錯誤（HTTP ${response.status}）：${message}`);
  }

  const data = (await response.json()) as GroqResponseBody;
  const usage: LlmUsage = {
    label: opts.label ?? 'chat',
    provider,
    model,
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: data.usage?.total_tokens ?? 0,
  };
  reportUsage(usage);
  recordRateLimit(rateKey, response.headers, usage.completionTokens);

  return { content: data.choices?.[0]?.message?.content ?? '', usage };
}

/** 從模型輸出抓出 JSON（容忍外面包了 ```json 區塊）。 */
export function extractJson(content: string): unknown {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((issue) => `- ${issue.path.join('.') || '(根)'}：${issue.message}`)
    .join('\n');
}

/**
 * 呼叫模型並以 Zod 驗證 JSON 輸出。
 * 失敗時把錯誤告訴模型重試 1 次，再失敗丟出 LLM_INVALID_OUTPUT。
 */
export async function chatJson<T>(
  model: string,
  messages: LlmMessage[],
  schema: z.ZodType<T>,
  opts: ChatOptions = {},
): Promise<{ data: T; usage: LlmUsage[] }> {
  const usages: LlmUsage[] = [];
  let conversation = messages;
  let lastProblem = '';
  let lastContent = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const label = attempt === 1 ? opts.label : `${opts.label ?? 'chat'} (retry)`;
    let content: string;
    try {
      const result = await chat(model, conversation, { ...opts, json: true, label });
      usages.push(result.usage);
      content = result.content;
      lastContent = content;
    } catch (error) {
      if (!(error instanceof InvalidJsonOutput)) throw error;
      lastProblem = '輸出不是合法的 JSON';
      conversation = [
        ...messages,
        {
          role: 'user',
          content: '上一次的輸出不是合法的 JSON。請只輸出一個符合格式的 JSON 物件。',
        },
      ];
      continue;
    }

    let parsedJson: unknown;
    try {
      parsedJson = extractJson(content);
    } catch {
      lastProblem = '輸出不是合法的 JSON';
      conversation = [
        ...messages,
        { role: 'assistant', content },
        { role: 'user', content: '上面的輸出不是合法的 JSON。請只輸出一個符合格式的 JSON 物件。' },
      ];
      continue;
    }

    const result = schema.safeParse(parsedJson);
    if (result.success) return { data: result.data, usage: usages };

    lastProblem = describeIssues(result.error);
    if (process.env.NODE_ENV !== 'production' && attempt === 1) {
      console.info(`[llm] ${opts.label ?? 'chat'} 格式不符，重試：\n${lastProblem}`);
    }
    // 不把上次的整份輸出貼回去（太佔每分鐘額度），只附上錯誤清單讓模型重新生成
    conversation = [
      ...messages,
      {
        role: 'user',
        content: `你上一次輸出的 JSON 有以下問題：\n${lastProblem}\n請重新輸出完整的 JSON，並避免這些問題。`,
      },
    ];
  }

  throw new AppError('LLM_INVALID_OUTPUT', 'AI 回覆的格式不正確，請再試一次', {
    // 原始輸出只放在 cause 供伺服器記錄除錯，API 回應只會帶 code 與 message
    cause: new Error(
      `${opts.label ?? 'chat'}: ${lastProblem}\n--- 最後一次原始輸出 ---\n${lastContent.slice(0, 3000)}`,
    ),
  });
}
