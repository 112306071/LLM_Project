/** LLM 服務設定（都是 OpenAI 相容端點）。 */
export type Provider = 'groq' | 'gemini';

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
}

export const PROVIDERS: Record<Provider, ProviderConfig> = {
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    keyEnv: 'GROQ_API_KEY',
    bigModelEnv: 'GROQ_MODEL_BIG',
    smallModelEnv: 'GROQ_MODEL_SMALL',
    supportsIncludeReasoning: true,
    maxTokensScale: 1,
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    keyEnv: 'GEMINI_API_KEY',
    bigModelEnv: 'GEMINI_MODEL_BIG',
    smallModelEnv: 'GEMINI_MODEL_SMALL',
    supportsIncludeReasoning: false,
    maxTokensScale: 2,
  },
};

let defaultProvider: Provider = 'groq';

/** 預設優先使用的服務；額度用完時由 lib/ai/llm.ts 自動改用其他服務接力。 */
export function getDefaultProvider(): Provider {
  return defaultProvider;
}

/** CLI 用：手動指定服務（例：--provider gemini）。 */
export function setDefaultProvider(provider: Provider) {
  defaultProvider = provider;
}

export function isProvider(value: unknown): value is Provider {
  return value === 'groq' || value === 'gemini';
}
