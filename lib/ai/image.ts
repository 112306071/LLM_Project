/**
 * 生圖（SPEC 6.7）：OpenAI（有設定 OPENAI_IMAGE_MODEL 時）→ Cloudflare Workers AI（有金鑰時）
 * → IMAGE_FALLBACK=pollinations 時改用 Pollinations → 都失敗回 null。
 * 生圖失敗不影響遊戲（前端顯示預設插圖），所以這裡不丟錯誤。
 */
import { IMAGE_SIZE, type ImageKind } from './imageStyle';

export const IMAGE_TIMEOUT_MS = 60_000;
/** OpenAI 生圖通常 25～35 秒；偶爾會卡很久，90 秒沒回應就改用備援，不讓玩家一直等 */
export const OPENAI_IMAGE_TIMEOUT_MS = 90_000;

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

export async function openaiImage(req: ImageRequest, fetcher: FetchLike): Promise<string | null> {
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
    signal: AbortSignal.timeout(OPENAI_IMAGE_TIMEOUT_MS),
  });
  const json = (await response.json().catch(() => ({}))) as OpenAiImageJson;
  const b64 = json.data?.[0]?.b64_json;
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
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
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
  const response = await fetcher(url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.startsWith('image/')) {
    log(`Pollinations HTTP ${response.status}：${(await response.text()).slice(0, 200)}`);
    return null;
  }
  return toDataUrl(await response.arrayBuffer(), type);
}

/** 依序嘗試各服務；全部失敗回 null。 */
export async function generateImage(
  req: ImageRequest,
  fetcher: FetchLike = fetch,
): Promise<string | null> {
  for (const [name, provider] of [
    ['OpenAI', openaiImage],
    ['Cloudflare', cloudflareImage],
    ['Pollinations', pollinationsImage],
  ] as const) {
    try {
      const image = await provider(req, fetcher);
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
