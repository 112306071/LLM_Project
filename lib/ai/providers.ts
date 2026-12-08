/** LLM 服務設定（都是 OpenAI 相容端點）。 */
export type Provider = 'groq' | 'gemini' | 'openai';

export interface ProviderConfig {
  url: string;
  keyEnv: string;
  bigModelEnv: string;
  smallModelEnv: string;
  /** Groq 專用參數：不回傳推理內容 */
  supportsIncludeReasoning: boolean;
  /**
   * max_tokens 的倍率。Gemini 的 max_tokens 含思考 tokens，且沒有 Groq 每分鐘 8K 的限制，
   * 放寬以免輸出被截斷。
   */
  maxTokensScale: number;
  /** OpenAI 新模型改用 max_completion_tokens（舊名 max_tokens 會被拒絕） */
  maxTokensParam: 'max_tokens' | 'max_completion_tokens';
  /** OpenAI 推理模型只接受預設 temperature（1），送其他值會 400 */
  supportsTemperature: boolean;
  /** 單次請求的逾時（毫秒）。OpenAI 推理模型寫長篇 JSON 常超過 90 秒 */
  requestTimeoutMs: number;
}

export const PROVIDERS: Record<Provider, ProviderConfig> = {
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    keyEnv: 'GROQ_API_KEY',
    bigModelEnv: 'GROQ_MODEL_BIG',
    smallModelEnv: 'GROQ_MODEL_SMALL',
    supportsIncludeReasoning: true,
    maxTokensScale: 1,
    maxTokensParam: 'max_tokens',
    supportsTemperature: true,
    requestTimeoutMs: 90_000,
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    keyEnv: 'GEMINI_API_KEY',
    bigModelEnv: 'GEMINI_MODEL_BIG',
    smallModelEnv: 'GEMINI_MODEL_SMALL',
    supportsIncludeReasoning: false,
    maxTokensScale: 2,
    maxTokensParam: 'max_tokens',
    supportsTemperature: true,
    requestTimeoutMs: 90_000,
  },
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    keyEnv: 'OPENAI_API_KEY',
    bigModelEnv: 'OPENAI_MODEL_BIG',
    smallModelEnv: 'OPENAI_MODEL_SMALL',
    supportsIncludeReasoning: false,
    // 付費額度沒有每分鐘 8K 的限制，放寬以免推理模型的輸出被截斷
    maxTokensScale: 2,
    maxTokensParam: 'max_completion_tokens',
    supportsTemperature: false,
    requestTimeoutMs: 240_000,
  },
};

let defaultProvider: Provider | null = null;

/**
 * 預設優先使用的服務：CLI 指定的 > 環境變數 LLM_PROVIDER > groq。
 * 額度用完時由 lib/ai/llm.ts 自動改用其他服務接力。
 */
export function getDefaultProvider(): Provider {
  if (defaultProvider) return defaultProvider;
  const fromEnv = process.env.LLM_PROVIDER?.trim();
  return isProvider(fromEnv) ? fromEnv : 'groq';
}

/** CLI 用：手動指定服務（例：--provider gemini）；傳 null 改回依環境變數決定。 */
export function setDefaultProvider(provider: Provider | null) {
  defaultProvider = provider;
}

export function isProvider(value: unknown): value is Provider {
  return value === 'groq' || value === 'gemini' || value === 'openai';
}
