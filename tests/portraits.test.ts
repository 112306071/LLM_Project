import { beforeEach, describe, expect, it } from 'vitest';
import type { PostJson } from '@/lib/game/api';
import { forEachLimited, requestPortrait, resetPortraitRequests } from '@/lib/game/portraits';

beforeEach(() => resetPortraitRequests());

describe('嫌疑人頭像（portraits.ts）', () => {
  it('同一位嫌疑人只要一次圖；失敗回 null 也不重發', async () => {
    const bodies: unknown[] = [];
    const post = (async (_url: string, body: unknown) => {
      bodies.push(body);
      if ((body as { suspectId: string }).suspectId === 'maid') throw new Error('boom');
      return { image: 'data:wife' };
    }) as PostJson;

    expect(await requestPortrait('c1', 'wife', 'S', post)).toBe('data:wife');
    expect(await requestPortrait('c1', 'wife', 'S', post)).toBe('data:wife');
    expect(await requestPortrait('c1', 'maid', 'S', post)).toBeNull();
    expect(await requestPortrait('c1', 'maid', 'S', post)).toBeNull();
    expect(bodies).toEqual([
      { sealed: 'S', kind: 'portrait', suspectId: 'wife' },
      { sealed: 'S', kind: 'portrait', suspectId: 'maid' },
    ]);
  });

  it('forEachLimited：全部處理完，同時最多 limit 個', async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    await forEachLimited([1, 2, 3, 4, 5], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      done.push(n);
      running--;
    });
    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
    await forEachLimited([], 2, async () => {
      throw new Error('不該被呼叫');
    });
  });
});
