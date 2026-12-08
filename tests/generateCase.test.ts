import { describe, expect, it } from 'vitest';
import { ApiError, type PostJson } from '@/lib/game/api';
import {
  generateCase,
  GenerationStopped,
  MAX_WAITS_PER_STEP,
  type GenProgress,
} from '@/lib/game/generateCase';
import { toPublicCase } from '@/lib/case/toPublicCase';
import { easyCase } from './fixtures/easyCase';

const publicCase = toPublicCase(easyCase);
type Reply = unknown | Error;

/** 依網址排隊回覆；沒有排到的步驟用預設回覆。 */
function fakeServer(queues: Partial<Record<string, Reply[]>> = {}) {
  const calls: { url: string; body: unknown }[] = [];
  let suspectsCalls = 0;
  const defaults: Record<string, () => unknown> = {
    '/api/case/outline': () => ({ draftSealed: 'd-outline' }),
    '/api/case/suspects': () => {
      suspectsCalls++;
      return { draftSealed: `d-s${suspectsCalls}`, done: suspectsCalls % 4 === 0 };
    },
    '/api/case/clues': () => ({ draftSealed: 'd-clues' }),
    '/api/case/verify': () => ({ passed: true, sealed: 'SEALED', publicCase }),
  };
  const post: PostJson = async <T>(url: string, body: unknown) => {
    calls.push({ url, body });
    const queued = queues[url]?.shift();
    const reply = queued !== undefined ? queued : defaults[url]();
    if (reply instanceof Error) throw reply;
    return reply as T;
  };
  return { post, calls, urls: () => calls.map((c) => c.url) };
}

const noSleep = async () => {};
const rateLimited = (sec: number) => new ApiError('RATE_LIMITED', 'busy', sec);

async function run(server: ReturnType<typeof fakeServer>, signal?: AbortSignal) {
  const progress: GenProgress[] = [];
  const result = await generateCase({
    difficulty: 'easy',
    post: server.post,
    sleep: noSleep,
    signal,
    onProgress: (p) => progress.push(p),
  });
  return { result, progress };
}

async function stopReason(server: ReturnType<typeof fakeServer>, signal?: AbortSignal) {
  try {
    await run(server, signal);
  } catch (error) {
    if (error instanceof GenerationStopped) return error;
    throw error;
  }
  throw new Error('預期會停止');
}

describe('generateCase', () => {
  it('依序跑完 outline → 4 位嫌疑人 → 證物 → 驗證', async () => {
    const server = fakeServer();
    const { result, progress } = await run(server);
    expect(result.sealed).toBe('SEALED');
    expect(server.urls()).toEqual([
      '/api/case/outline',
      ...Array(4).fill('/api/case/suspects'),
      '/api/case/clues',
      '/api/case/verify',
    ]);
    expect(progress.at(-1)).toMatchObject({ step: 'verify', suspectsDone: 4, suspectsTotal: 4 });
    // 每一步都把上一步的 draftSealed 傳下去
    expect(server.calls.at(-1)?.body).toEqual({ draftSealed: 'd-clues' });
  });

  it('驗證沒過就帶 feedback 重來，第 3 次通過', async () => {
    const server = fakeServer({
      '/api/case/verify': [
        { passed: false, feedback: ['太簡單'] },
        { passed: false, feedback: ['找不到兇手'] },
      ],
    });
    const { result, progress } = await run(server);
    expect(result.sealed).toBe('SEALED');
    const outlines = server.calls.filter((c) => c.url === '/api/case/outline');
    expect(outlines.map((c) => c.body)).toEqual([
      { difficulty: 'easy', feedback: undefined },
      { difficulty: 'easy', feedback: ['太簡單'] },
      { difficulty: 'easy', feedback: ['找不到兇手'] },
    ]);
    expect(progress.at(-1)?.attempt).toBe(3);
  });

  it('3 次都沒過 → failed', async () => {
    const failed = { passed: false, feedback: ['x'] };
    const server = fakeServer({ '/api/case/verify': [failed, failed, failed] });
    expect((await stopReason(server)).reason).toBe('failed');
  });

  it('每分鐘限流：倒數後重試同一步', async () => {
    const server = fakeServer({ '/api/case/clues': [rateLimited(3)] });
    const { progress } = await run(server);
    const waits = progress.map((p) => p.waitSec).filter((s) => s !== null);
    expect(waits).toEqual([3, 2, 1]);
    expect(server.urls().filter((u) => u === '/api/case/clues')).toHaveLength(2);
    expect(server.urls().filter((u) => u === '/api/case/outline')).toHaveLength(1);
  });

  it('每日額度用完（超過 60 秒）→ quota，不再重試', async () => {
    const server = fakeServer({ '/api/case/outline': [rateLimited(3600)] });
    const stop = await stopReason(server);
    expect(stop.reason).toBe('quota');
    expect(stop.message).toContain('精選案件');
    expect(server.calls).toHaveLength(1);
  });

  it(`同一步限流超過 ${MAX_WAITS_PER_STEP} 次 → busy`, async () => {
    const server = fakeServer({
      '/api/case/outline': Array.from({ length: MAX_WAITS_PER_STEP + 1 }, () => rateLimited(1)),
    });
    expect((await stopReason(server)).reason).toBe('busy');
    expect(server.calls).toHaveLength(MAX_WAITS_PER_STEP + 1);
  });

  it('AI 輸出格式連錯（LLM_INVALID_OUTPUT）算一次失敗的嘗試，換新大綱', async () => {
    const server = fakeServer({
      '/api/case/suspects': [new ApiError('LLM_INVALID_OUTPUT', '格式不正確')],
    });
    const { result, progress } = await run(server);
    expect(result.sealed).toBe('SEALED');
    expect(server.urls().filter((u) => u === '/api/case/outline')).toHaveLength(2);
    expect(progress.at(-1)?.attempt).toBe(2);
  });

  it('其他錯誤 → error，帶伺服器的訊息', async () => {
    const server = fakeServer({ '/api/case/clues': [new ApiError('INTERNAL', '伺服器壞了')] });
    const stop = await stopReason(server);
    expect(stop).toMatchObject({ reason: 'error', message: '伺服器壞了' });
  });

  it('取消 → cancelled，不再送出下一步', async () => {
    const controller = new AbortController();
    const server = fakeServer();
    const post: PostJson = async <T>(url: string, body: unknown) => {
      controller.abort();
      return server.post<T>(url, body);
    };
    const stop = await stopReason({ ...server, post }, controller.signal);
    expect(stop.reason).toBe('cancelled');
    expect(server.calls).toHaveLength(1);
  });
});
