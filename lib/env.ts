import { getDefaultProvider, PROVIDERS, type Provider } from '@/lib/ai/providers';

/** 讀取必填的環境變數；缺少時丟出設定錯誤（伺服器端問題，不是玩家的錯）。 */
export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`環境變數 ${name} 未設定，請檢查 .env.local`);
  }
  return value;
}

export interface ModelNames {
  big: string;
  small: string;
}

/** 模型名稱一律從環境變數讀，不寫死在程式裡。 */
export function getModels(provider: Provider = getDefaultProvider()): ModelNames {
  const config = PROVIDERS[provider];
  return {
    big: requireEnv(config.bigModelEnv),
    small: requireEnv(config.smallModelEnv),
  };
}
