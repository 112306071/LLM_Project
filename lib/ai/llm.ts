/**
 * LLM 統一入口：先用預設服務（Groq），每日額度用完時改用另一個服務（Gemini）接力。
 *
 * - 「每日額度用完」= RATE_LIMITED 且 retryAfterSec 超過 60 秒；每分鐘限流（≤ 60 秒）照常丟給呼叫端倒數重試。
 * - 用完的服務會記住到 retry-after 到期為止，之後的呼叫直接跳過它。
 * - 所有服務都用完時丟出 RATE_LIMITED（retryAfterSec > 60），前端據此提示改選精選案件。
 */
import type { z } from 'zod';
import { getModels, type ModelNames } from '@/lib/env';
import { AppError } from '@/lib/errors';
import {
  chat,
  chatJson,
  type ChatOptions,
  type ChatResult,
  type LlmMessage,
  type LlmUsage,
} from './groq';
import { getDefaultProvider, PROVIDERS, type Provider } from './providers';

export type ModelTier = 'big' | 'small';

/** retry-after 超過這個秒數就視為每日額度用完（SPEC 附錄 A）。 */
export const DAILY_LIMIT_THRESHOLD_SEC = 60;

/** 服務 → 額度恢復的時間點（epoch ms） */
const exhaustedUntil = new Map<Provider, number>();

/** 金鑰與兩個模型名稱都有設定，才算可以使用。 */
export function isProviderConfigured(provider: Provider): boolean {
  const config = PROVIDERS[provider];
  return [config.keyEnv, config.bigModelEnv, config.smallModelEnv].every((name) =>
    Boolean(process.env[name]?.trim()),
  );
}

/** 嘗試順序：預設服務優先，其餘有設定的服務依序接力。 */
export function providerOrder(): Provider[] {
  const first = getDefaultProvider();
  const others = (Object.keys(PROVIDERS) as Provider[]).filter(
    (p) => p !== first && isProviderConfigured(p),
  );
  return [first, ...others];
}

function isExhausted(provider: Provider, now = Date.now()): boolean {
  const until = exhaustedUntil.get(provider);
  return until !== undefined && now < until;
}

export function isDailyLimitError(error: unknown): error is AppError {
  return (
    error instanceof AppError &&
    error.code === 'RATE_LIMITED' &&
    (error.retryAfterSec ?? 0) > DAILY_LIMIT_THRESHOLD_SEC
  );
}

/** 目前會被使用的服務（第一個還沒用完的）。 */
export function activeProvider(): Provider {
  return providerOrder().find((p) => !isExhausted(p)) ?? getDefaultProvider();
}

/** 目前會被使用的模型名稱（寫入 CaseFile.meta.models）。 */
export function activeModels(): ModelNames {
  return getModels(activeProvider());
}

/** 測試用：清除「額度用完」的記錄。 */
export function resetRelayState() {
  exhaustedUntil.clear();
}

function allExhaustedError(): AppError {
  const now = Date.now();
  const waits = [...exhaustedUntil.values()].map((until) => Math.ceil((until - now) / 1000));
  const retryAfterSec = Math.max(DAILY_LIMIT_THRESHOLD_SEC + 1, Math.min(...waits));
  return new AppError('RATE_LIMITED', 'AI 今日額度已用完，請改選精選案件', { retryAfterSec });
}

async function withRelay<T>(
  tier: ModelTier,
  run: (provider: Provider, model: string) => Promise<T>,
): Promise<T> {
  const candidates = providerOrder().filter((p) => !isExhausted(p));
  if (candidates.length === 0) throw allExhaustedError();

  for (const [index, provider] of candidates.entries()) {
    try {
      return await run(provider, getModels(provider)[tier]);
    } catch (error) {
      if (!isDailyLimitError(error)) throw error;
      exhaustedUntil.set(provider, Date.now() + (error.retryAfterSec ?? 0) * 1000);
      const next = candidates[index + 1];
      if (process.env.NODE_ENV !== 'production') {
        console.info(
          `[llm] ${provider} 每日額度用完${next ? `，改用 ${next} 接力` : '，沒有其他服務可接力'}`,
        );
      }
    }
  }
  throw allExhaustedError();
}

export type LlmOptions = Omit<ChatOptions, 'provider'>;

/** 呼叫模型並以 Zod 驗證 JSON 輸出（含重試 1 次）；每日額度用完時自動接力。 */
export function llmJson<T>(
  tier: ModelTier,
  messages: LlmMessage[],
  schema: z.ZodType<T>,
  opts: LlmOptions = {},
): Promise<{ data: T; usage: LlmUsage[] }> {
  return withRelay(tier, (provider, model) =>
    chatJson(model, messages, schema, { ...opts, provider }),
  );
}

/** 一般文字輸出；每日額度用完時自動接力。 */
export function llmChat(
  tier: ModelTier,
  messages: LlmMessage[],
  opts: LlmOptions = {},
): Promise<ChatResult> {
  return withRelay(tier, (provider, model) => chat(model, messages, { ...opts, provider }));
}
