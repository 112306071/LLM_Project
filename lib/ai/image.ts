/**
 * 生圖（SPEC 6.7）：OpenAI（有設定 OPENAI_IMAGE_MODEL 時；卡住時重試一次）
 * → Cloudflare Workers AI（有金鑰時）→ IMAGE_FALLBACK=pollinations 時改用 Pollinations
 * → 都失敗回 null。生圖失敗不影響遊戲（前端顯示預設插圖），所以這裡不丟錯誤。
 */
import { IMAGE_SIZE, type ImageKind } from './imageStyle';

export const IMAGE_TIMEOUT_MS = 60_000;
/**
 * OpenAI 生圖通常 15～35 秒，偶爾會卡住不回應。每次最多等 110 秒；
 * 逾時、連線中斷或 5xx 時重試一次（卡住的請求重發多半就正常）。
 */
export const OPENAI_IMAGE_TIMEOUT_MS = 110_000;
export const OPENAI_IMAGE_ATTEMPTS = 2;
/** 一次生圖的總時限：/api/image 的 maxDuration 是 300 秒，留一點餘裕 */
export const IMAGE_BUDGET_MS = 285_000;
/** 剩下的時間不到這麼多，就不再嘗試下一次 */
const MIN_ATTEMPT_MS = 15_000;

/** OpenAI 生圖的尺寸（只支援固定幾種）：現場圖用橫向，肖像用正方形 */
const OPENAI_SIZE: Record<ImageRequest['kind'], string> = {
  scene: '1536x1024',
  portrait: '1024x1024',
};
const OPENAI_QUALITIES = ['low', 'medium', 'high'] as const;
type OpenAiQuality = (typeof OPENAI_QUALITIES)[number];

/**
 * 畫質：現場圖用 OPENAI_IMAGE_QUALITY（預設 medium）；肖像只會縮成小頭像，
 * 用 OPENAI_PORTRAIT_QUALITY（預設 low，費用約 medium 的四分之一）。
 */
export function openaiQuality(kind: ImageKind): OpenAiQuality {
  const [name, fallback]: [string, OpenAiQuality] =
    kind === 'portrait' ? ['OPENAI_PORTRAIT_QUALITY', 'low'] : ['OPENAI_IMAGE_QUALITY', 'medium'];
  const value = process.env[name]?.trim();
  return OPENAI_QUALITIES.find((q) => q === value) ?? fallback;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ImageRequest {
  kind: ImageKind;
  /** 已接上風格後綴的完整 prompt */
  prompt: string;
  /** 同一個案件固定種子，重試時畫面一致 */
  seed: number;
}

/** 失敗一律記錄（部署後才查得到原因）；成功只在開發模式記錄。 */
function log(message: string, failure = true) {
  if (failure) console.warn(`[image] ${message}`);
  else if (process.env.NODE_ENV !== 'production') console.info(`[image] ${message}`);
}

function toDataUrl(bytes: ArrayBuffer, contentType: string): string {
  return `data:${contentType};base64,${Buffer.from(bytes).toString('base64')}`;
}

/** 文字轉成穩定的正整數種子。 */
export function seedFrom(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 1_000_000;
}

interface OpenAiImageJson {
  data?: { b64_json?: string }[];
  error?: { message?: string; code?: string };
}

/**
 * 呼叫一次 OpenAI。沒設定或不值得重試的失敗（額度用完、內容不符規定…）回 null；
 * 逾時、連線中斷、5xx 會丟出錯誤，由呼叫端決定要不要重試。
 */
export async function openaiImage(
  req: ImageRequest,
  fetcher: FetchLike,
  timeoutMs = OPENAI_IMAGE_TIMEOUT_MS,
): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_IMAGE_MODEL?.trim();
  if (!key || !model) return null;

  const response = await fetcher('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt: req.prompt,
      size: OPENAI_SIZE[req.kind],
      quality: openaiQuality(req.kind),
      n: 1,
      // JPEG 比 PNG 小很多，存進 localStorage 才不會爆
      output_format: 'jpeg',
      output_compression: 80,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await response.json().catch(() => ({}))) as OpenAiImageJson;
  const b64 = json.data?.[0]?.b64_json;
  if (response.status >= 500) {
    throw new Error(`OpenAI HTTP ${response.status}：${json.error?.message?.slice(0, 200) ?? ''}`);
  }
  if (!response.ok || !b64) {
    log(`OpenAI HTTP ${response.status}：${json.error?.message?.slice(0, 200) ?? '沒有回傳圖片'}`);
    return null;
  }
  return `data:image/jpeg;base64,${b64}`;
}

interface CloudflareJson {
  success?: boolean;
  result?: { image?: string };
  errors?: { message?: string }[];
}

export async function cloudflareImage(
  req: ImageRequest,
  fetcher: FetchLike,
  timeoutMs = IMAGE_TIMEOUT_MS,
): Promise<string | null> {
  const account = process.env.CF_ACCOUNT_ID?.trim();
  const token = process.env.CF_API_TOKEN?.trim();
  const model = process.env.CF_IMAGE_MODEL?.trim();
  if (!account || !token || !model) return null;

  // flux-1-schnell 只吃 prompt 與 steps；其他模型（如 SDXL）才能指定尺寸
  const body: Record<string, unknown> = { prompt: req.prompt };
  if (model.includes('flux')) body.steps = 4;
  else Object.assign(body, IMAGE_SIZE[req.kind], { seed: req.seed });

  const response = await fetcher(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    },
  );
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok) {
    log(`Cloudflare HTTP ${response.status}：${(await response.text()).slice(0, 200)}`);
    return null;
  }
  // 有的模型直接回圖片，flux 回 JSON（base64 JPEG）
  if (type.startsWith('image/')) return toDataUrl(await response.arrayBuffer(), type);
  const json = (await response.json()) as CloudflareJson;
  if (!json.result?.image) {
    log(`Cloudflare 沒有回傳圖片：${json.errors?.[0]?.message ?? '(no message)'}`);
    return null;
  }
  return `data:image/jpeg;base64,${json.result.image}`;
}

export async function pollinationsImage(
  req: ImageRequest,
  fetcher: FetchLike,
  timeoutMs = IMAGE_TIMEOUT_MS,
): Promise<string | null> {
  if (process.env.IMAGE_FALLBACK?.trim() !== 'pollinations') return null;
  const { width, height } = IMAGE_SIZE[req.kind];
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    seed: String(req.seed),
    nologo: 'true',
  });
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(req.prompt)}?${params}`;
  const response = await fetcher(url, { signal: AbortSignal.timeout(timeoutMs) });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.startsWith('image/')) {
    log(`Pollinations HTTP ${response.status}：${(await response.text()).slice(0, 200)}`);
    return null;
  }
  return toDataUrl(await response.arrayBuffer(), type);
}

/** OpenAI 卡住（逾時、連線中斷、5xx）時重試，最多 OPENAI_IMAGE_ATTEMPTS 次。 */
async function openaiWithRetry(
  req: ImageRequest,
  fetcher: FetchLike,
  remainingMs: () => number,
): Promise<string | null> {
  for (let attempt = 1; attempt <= OPENAI_IMAGE_ATTEMPTS; attempt++) {
    const timeoutMs = Math.min(OPENAI_IMAGE_TIMEOUT_MS, remainingMs());
    if (timeoutMs < MIN_ATTEMPT_MS) return null;
    try {
      return await openaiImage(req, fetcher, timeoutMs);
    } catch (error) {
      log(`OpenAI 第 ${attempt} 次失敗：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return null;
}

type Provider = (
  req: ImageRequest,
  fetcher: FetchLike,
  timeoutMs: number,
) => Promise<string | null>;

/**
 * 依序嘗試各服務，全部失敗回 null。總時間不超過 budgetMs（預設 IMAGE_BUDGET_MS），
 * 剩下的時間不夠就不再試下一個。
 */
export async function generateImage(
  req: ImageRequest,
  fetcher: FetchLike = fetch,
  { budgetMs = IMAGE_BUDGET_MS }: { budgetMs?: number } = {},
): Promise<string | null> {
  const deadline = Date.now() + budgetMs;
  const remainingMs = () => deadline - Date.now();
  const providers: [string, Provider][] = [
    ['OpenAI', (r, f) => openaiWithRetry(r, f, remainingMs)],
    ['Cloudflare', cloudflareImage],
    ['Pollinations', pollinationsImage],
  ];
  for (const [name, provider] of providers) {
    const timeoutMs = Math.min(IMAGE_TIMEOUT_MS, remainingMs());
    if (name !== 'OpenAI' && timeoutMs < MIN_ATTEMPT_MS) break;
    try {
      const image = await provider(req, fetcher, timeoutMs);
      if (image) {
        log(`${name} 成功（${Math.round(image.length / 1024)} KB）`, false);
        return image;
      }
    } catch (error) {
      log(`${name} 失敗：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return null;
}
