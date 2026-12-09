import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateImage, seedFrom, type FetchLike, type ImageRequest } from '@/lib/ai/image';
import { buildImagePrompt, IMAGE_STYLE } from '@/lib/ai/imageStyle';
import { caseImage, imageDescription } from '@/lib/case/image';
import { toPublicCase } from '@/lib/case/toPublicCase';
import type { PostJson } from '@/lib/game/api';
import { requestSceneImage, resetSceneImageRequests } from '@/lib/game/sceneImage';
import { newCaseState, useGameStore } from '@/lib/game/store';
import { easyCase } from './fixtures/easyCase';

const req: ImageRequest = { kind: 'scene', prompt: 'a study at night, noir', seed: 42 };
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function fakeFetch(...replies: (Response | Error)[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const reply = replies.shift();
    if (!reply) throw new Error('沒有排到回覆');
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { fetcher, calls };
}

const cfJson = (image: string) =>
  new Response(JSON.stringify({ success: true, result: { image } }), {
    headers: { 'content-type': 'application/json' },
  });
const imageResponse = () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
const jsonError = (status: number) =>
  new Response(JSON.stringify({ error: 'limit' }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

beforeEach(() => {
  vi.stubEnv('OPENAI_API_KEY', '');
  vi.stubEnv('OPENAI_IMAGE_MODEL', '');
  vi.stubEnv('CF_ACCOUNT_ID', 'acc');
  vi.stubEnv('CF_API_TOKEN', 'tok');
  vi.stubEnv('CF_IMAGE_MODEL', '@cf/black-forest-labs/flux-1-schnell');
  vi.stubEnv('IMAGE_FALLBACK', 'pollinations');
});
afterEach(() => vi.unstubAllEnvs());

describe('生圖服務（image.ts）', () => {
  const openaiJson = (b64: string) =>
    new Response(JSON.stringify({ data: [{ b64_json: b64 }] }), {
      headers: { 'content-type': 'application/json' },
    });

  it('有設定 OpenAI 生圖模型就優先用：橫向 JPEG、預設中畫質', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    const { fetcher, calls } = fakeFetch(openaiJson('SU1H'));
    expect(await generateImage(req, fetcher)).toBe('data:image/jpeg;base64,SU1H');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.openai.com/v1/images/generations');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      model: 'gpt-image-x',
      prompt: req.prompt,
      size: '1536x1024',
      quality: 'medium',
      n: 1,
      output_format: 'jpeg',
      output_compression: 80,
    });
  });

  it('OpenAI 畫質可由環境變數調整，肖像用正方形；不合法的畫質用預設值', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    vi.stubEnv('OPENAI_IMAGE_QUALITY', 'low');
    const first = fakeFetch(openaiJson('QQ=='));
    await generateImage(req, first.fetcher);
    expect(JSON.parse(String(first.calls[0].init?.body)).quality).toBe('low');
    vi.stubEnv('OPENAI_IMAGE_QUALITY', 'ultra');
    const second = fakeFetch(openaiJson('QQ=='));
    await generateImage(req, second.fetcher);
    expect(JSON.parse(String(second.calls[0].init?.body)).quality).toBe('medium');
  });

  it('肖像用正方形，畫質另由 OPENAI_PORTRAIT_QUALITY 設定（預設 low）', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    vi.stubEnv('OPENAI_IMAGE_QUALITY', 'high');
    const first = fakeFetch(openaiJson('QQ=='));
    await generateImage({ ...req, kind: 'portrait' }, first.fetcher);
    expect(JSON.parse(String(first.calls[0].init?.body))).toMatchObject({
      size: '1024x1024',
      quality: 'low',
    });
    vi.stubEnv('OPENAI_PORTRAIT_QUALITY', 'medium');
    const second = fakeFetch(openaiJson('QQ=='));
    await generateImage({ ...req, kind: 'portrait' }, second.fetcher);
    expect(JSON.parse(String(second.calls[0].init?.body)).quality).toBe('medium');
  });

  it('OpenAI 失敗（例如額度用完）→ 改用 Cloudflare', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    const { fetcher, calls } = fakeFetch(
      new Response(JSON.stringify({ error: { message: 'insufficient_quota' } }), { status: 429 }),
      cfJson('Q0Y='),
    );
    expect(await generateImage(req, fetcher)).toBe('data:image/jpeg;base64,Q0Y=');
    expect(calls[1].url).toContain('api.cloudflare.com');
  });

  it('OpenAI 逾時或 5xx → 重試一次；成功就不用備援', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const first = fakeFetch(timeout, openaiJson('T0s='));
    expect(await generateImage(req, first.fetcher)).toBe('data:image/jpeg;base64,T0s=');
    expect(first.calls.map((c) => c.url)).toEqual([
      'https://api.openai.com/v1/images/generations',
      'https://api.openai.com/v1/images/generations',
    ]);

    const second = fakeFetch(jsonError(503), jsonError(502), cfJson('Q0Y='));
    expect(await generateImage(req, second.fetcher)).toBe('data:image/jpeg;base64,Q0Y=');
    expect(second.calls).toHaveLength(3);
    expect(second.calls[2].url).toContain('api.cloudflare.com');
  });

  it('OpenAI 額度用完（429）不重試，直接換 Cloudflare', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    const { fetcher, calls } = fakeFetch(jsonError(429), cfJson('Q0Y='));
    expect(await generateImage(req, fetcher)).toBe('data:image/jpeg;base64,Q0Y=');
    expect(calls).toHaveLength(2);
  });

  it('剩下的時間不夠就不再嘗試', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'gpt-image-x');
    const { fetcher, calls } = fakeFetch(openaiJson('T0s='));
    expect(await generateImage(req, fetcher, { budgetMs: 5_000 })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('Cloudflare flux 回 base64 JSON → data URL；只送 prompt 與 steps', async () => {
    const { fetcher, calls } = fakeFetch(cfJson('QUJD'));
    expect(await generateImage(req, fetcher)).toBe('data:image/jpeg;base64,QUJD');
    expect(calls[0].url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/black-forest-labs/flux-1-schnell',
    );
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ prompt: req.prompt, steps: 4 });
    expect(new Headers(calls[0].init?.headers).get('authorization')).toBe('Bearer tok');
  });

  it('非 flux 模型帶尺寸與種子，直接回圖片也能用', async () => {
    vi.stubEnv('CF_IMAGE_MODEL', '@cf/bytedance/stable-diffusion-xl-lightning');
    const { fetcher, calls } = fakeFetch(imageResponse());
    expect(await generateImage(req, fetcher)).toBe('data:image/jpeg;base64,/9j/4A==');
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({
      width: 1024,
      height: 576,
      seed: 42,
    });
  });

  it('Cloudflare 失敗 → 改用 Pollinations', async () => {
    const { fetcher, calls } = fakeFetch(jsonError(500), imageResponse());
    expect(await generateImage(req, fetcher)).toMatch(/^data:image\/jpeg;base64,/);
    const url = new URL(calls[1].url);
    expect(url.host).toBe('image.pollinations.ai');
    expect(decodeURIComponent(url.pathname)).toBe(`/prompt/${req.prompt}`);
    expect(url.searchParams.get('width')).toBe('1024');
    expect(url.searchParams.get('seed')).toBe('42');
  });

  it('沒設 Cloudflare 金鑰就直接用 Pollinations', async () => {
    vi.stubEnv('CF_API_TOKEN', '');
    const { fetcher, calls } = fakeFetch(imageResponse());
    expect(await generateImage({ ...req, kind: 'portrait' }, fetcher)).not.toBeNull();
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0].url).searchParams.get('width')).toBe('512');
  });

  it('全部失敗（逾時、限流）→ null，不丟錯誤', async () => {
    const { fetcher } = fakeFetch(new DOMException('timeout', 'TimeoutError'), jsonError(402));
    expect(await generateImage(req, fetcher)).toBeNull();
  });

  it('IMAGE_FALLBACK 不是 pollinations 時不用備援', async () => {
    vi.stubEnv('IMAGE_FALLBACK', 'none');
    const { fetcher, calls } = fakeFetch(jsonError(500));
    expect(await generateImage(req, fetcher)).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('Cloudflare 回 JSON 但沒有圖片 → 視為失敗', async () => {
    vi.stubEnv('IMAGE_FALLBACK', 'none');
    const { fetcher } = fakeFetch(
      new Response(JSON.stringify({ success: false, errors: [{ message: 'bad' }] }), {
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(await generateImage(req, fetcher)).toBeNull();
  });
});

describe('案件的圖（lib/case/image.ts）', () => {
  it('現場圖用劇本描述＋固定風格；種子固定', async () => {
    const { fetcher, calls } = fakeFetch(cfJson('QQ=='));
    await caseImage(easyCase, { sealed: 'S', kind: 'scene' }, fetcher);
    const prompt = JSON.parse(String(calls[0].init?.body)).prompt as string;
    expect(prompt.startsWith(easyCase.imagePrompts.scene.replace(/[.,\s]+$/, ''))).toBe(true);
    expect(prompt.endsWith(IMAGE_STYLE.scene)).toBe(true);
    expect(seedFrom('a')).toBe(seedFrom('a'));
    expect(seedFrom('a')).not.toBe(seedFrom('b'));
  });

  it('肖像要指定存在的嫌疑人', () => {
    expect(imageDescription(easyCase, { sealed: 'S', kind: 'portrait', suspectId: 'maid' })).toBe(
      easyCase.imagePrompts.portraits.maid,
    );
    expect(() => imageDescription(easyCase, { sealed: 'S', kind: 'portrait' })).toThrow();
    expect(() =>
      imageDescription(easyCase, { sealed: 'S', kind: 'portrait', suspectId: 'ghost' }),
    ).toThrow();
  });

  it('風格後綴不重複句點', () => {
    expect(buildImagePrompt('portrait', 'an old man. ')).toBe(
      `an old man, ${IMAGE_STYLE.portrait}`,
    );
  });
});

describe('前端要現場圖（sceneImage.ts）', () => {
  beforeEach(() => resetSceneImageRequests());

  it('同一個案件只發一次請求，同時等待的共用結果', async () => {
    let calls = 0;
    const post: PostJson = async <T>() => {
      calls++;
      return { image: 'data:image/jpeg;base64,AA' } as T;
    };
    const [a, b] = await Promise.all([
      requestSceneImage('case-1', 'S', post),
      requestSceneImage('case-1', 'S', post),
    ]);
    expect(a).toBe('data:image/jpeg;base64,AA');
    expect(b).toBe(a);
    expect(await requestSceneImage('case-1', 'S', post)).toBe(a);
    expect(calls).toBe(1);
  });

  it('請求失敗回 null，不重試', async () => {
    let calls = 0;
    const post: PostJson = async () => {
      calls++;
      throw new Error('boom');
    };
    expect(await requestSceneImage('case-2', 'S', post)).toBeNull();
    expect(await requestSceneImage('case-2', 'S', post)).toBeNull();
    expect(calls).toBe(1);
  });

  it('圖回來時已經換了案件就不存', () => {
    useGameStore.setState(newCaseState('S', toPublicCase(easyCase), 'curated'));
    useGameStore.getState().setSceneImage('other-case', 'data:x');
    expect(useGameStore.getState().sceneImage).toBeUndefined();
    useGameStore.getState().setSceneImage(easyCase.id, 'data:x');
    expect(useGameStore.getState().sceneImage).toBe('data:x');
  });
});
