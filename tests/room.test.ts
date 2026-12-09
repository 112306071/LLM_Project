import { describe, expect, it } from 'vitest';
import { toPublicCase } from '@/lib/case/toPublicCase';
import { ApiError, type PostJson } from '@/lib/game/api';
import { askSuspect, HISTORY_MESSAGES_SENT } from '@/lib/game/interrogate';
import { MAX_WAITS_PER_STEP, RateLimitStop, withRateLimitRetry } from '@/lib/game/retry';
import {
  applyExchange,
  MAX_NOTES_CHARS,
  newCaseState,
  useGameStore,
  type ChatMessage,
  type Exchange,
} from '@/lib/game/store';
import { easyCase } from './fixtures/easyCase';

const noSleep = async () => {};
const rateLimited = (sec: number) => new ApiError('RATE_LIMITED', 'busy', sec);

function failingThen<T>(errors: Error[], value: T) {
  let calls = 0;
  const call = async () => {
    calls++;
    const error = errors.shift();
    if (error) throw error;
    return value;
  };
  return { call, calls: () => calls };
}

describe('限流重試（retry.ts）', () => {
  it('≤ 60 秒：倒數後重試同一步', async () => {
    const fake = failingThen([rateLimited(3)], 'ok');
    const waits: (number | null)[] = [];
    const result = await withRateLimitRetry(fake.call, {
      sleep: noSleep,
      onWait: (s) => waits.push(s),
    });
    expect(result).toBe('ok');
    expect(fake.calls()).toBe(2);
    expect(waits).toEqual([3, 2, 1, null]);
  });

  it('> 60 秒視為額度用完，不重試', async () => {
    const fake = failingThen([rateLimited(3600)], 'ok');
    await expect(withRateLimitRetry(fake.call, { sleep: noSleep })).rejects.toMatchObject({
      reason: 'quota',
    });
    expect(fake.calls()).toBe(1);
  });

  it(`每步最多等 ${MAX_WAITS_PER_STEP} 次`, async () => {
    const errors = Array.from({ length: 10 }, () => rateLimited(1));
    const fake = failingThen(errors, 'ok');
    const error = await withRateLimitRetry(fake.call, { sleep: noSleep }).catch((e) => e);
    expect(error).toBeInstanceOf(RateLimitStop);
    expect(error.reason).toBe('busy');
    expect(fake.calls()).toBe(MAX_WAITS_PER_STEP + 1);
  });

  it('其他錯誤直接丟出', async () => {
    const fake = failingThen([new ApiError('LLM_INVALID_OUTPUT', '格式不對')], 'ok');
    await expect(withRateLimitRetry(fake.call, { sleep: noSleep })).rejects.toMatchObject({
      code: 'LLM_INVALID_OUTPUT',
    });
  });
});

describe('一次問答（applyExchange）', () => {
  const start = newCaseState('SEALED', toPublicCase(easyCase), 'curated');
  const exchange = (overrides: Partial<Exchange> = {}): Exchange => ({
    suspectId: 'maid',
    question: '有停電嗎？',
    reply: '廚房跳電了。',
    brokeLie: false,
    unlockedClues: [],
    at: 1,
    ...overrides,
  });

  it('記錄對話並扣 1 次提問', () => {
    const next = applyExchange(start, exchange());
    expect(next.questionsLeft).toBe(start.questionsLeft - 1);
    expect(next.conversations.maid).toEqual([
      { role: 'player', content: '有停電嗎？', at: 1 },
      { role: 'suspect', content: '廚房跳電了。', brokeLie: false, at: 1 },
    ]);
    const again = applyExchange(next, exchange({ question: '幾點？', at: 2 }));
    expect(again.conversations.maid).toHaveLength(4);
    expect(again.conversations.butler).toBeUndefined();
  });

  it('新解鎖的證物加到清單最後，不重複', () => {
    const c1 = { id: 'c1', name: '配電箱紀錄', description: 'd' };
    const once = applyExchange(start, exchange({ unlockedClues: [c1] }));
    const twice = applyExchange(once, exchange({ unlockedClues: [c1] }));
    expect(twice.unlockedClues.map((c) => c.id)).toEqual(['c2', 'c3', 'c1']);
  });

  it('新證物標「新」，對話中加一行系統訊息', () => {
    const c1 = { id: 'c1', name: '配電箱紀錄', description: 'd' };
    const next = applyExchange(start, exchange({ unlockedClues: [c1] }));
    expect(next.newClueIds).toEqual(['c1']);
    expect(next.conversations.maid.at(-1)).toEqual({
      role: 'system',
      content: '取得新證物：配電箱紀錄',
      at: 1,
    });
    // 已經有的證物再解鎖一次不會再標新、也不會再出現系統訊息
    const again = applyExchange({ ...next, newClueIds: [] }, exchange({ unlockedClues: [c1] }));
    expect(again.newClueIds).toEqual([]);
    expect(again.conversations.maid.filter((m) => m.role === 'system')).toHaveLength(1);
  });

  it('出示過的證物就不再標「新」', () => {
    const state = { ...start, newClueIds: ['c1', 'c4'] };
    const next = applyExchange(state, exchange({ presentedClueId: 'c1', question: '' }));
    expect(next.newClueIds).toEqual(['c4']);
    expect(next.conversations.maid[0]).toEqual({
      role: 'player',
      content: '',
      presentedClueId: 'c1',
      at: 1,
    });
  });

  it('提問次數不會變成負數；出示的證物記在偵探的訊息上', () => {
    const next = applyExchange({ ...start, questionsLeft: 0 }, exchange({ presentedClueId: 'c2' }));
    expect(next.questionsLeft).toBe(0);
    expect(next.conversations.maid[0].presentedClueId).toBe('c2');
  });
});

describe('askSuspect', () => {
  it(`只送最近 ${HISTORY_MESSAGES_SENT} 則對話`, async () => {
    const bodies: unknown[] = [];
    const post: PostJson = async <T>(url: string, body: unknown) => {
      expect(url).toBe('/api/interrogate');
      bodies.push(body);
      return { reply: '嗯', unlockedClues: [], brokeLie: false } as T;
    };
    const history: ChatMessage[] = Array.from({ length: 30 }, (_, i) => ({
      role: 'player',
      content: String(i),
      at: i,
    }));
    const result = await askSuspect(
      { sealed: 'S', suspectId: 'maid', history, question: '?', unlockedClueIds: [] },
      { post },
    );
    expect(result.reply).toBe('嗯');
    const sent = (bodies[0] as { history: ChatMessage[] }).history;
    expect(sent).toHaveLength(HISTORY_MESSAGES_SENT);
    expect(sent[0].content).toBe('18');
  });
});

describe('證物標記與筆記（store actions）', () => {
  it('點開證物拿掉「新」；筆記超過上限會截斷', () => {
    useGameStore.setState({ newClueIds: ['c1', 'c4'], notes: '' });
    useGameStore.getState().markClueSeen('c1');
    expect(useGameStore.getState().newClueIds).toEqual(['c4']);
    useGameStore.getState().setNotes('管家說燈都開著');
    expect(useGameStore.getState().notes).toBe('管家說燈都開著');
    useGameStore.getState().setNotes('x'.repeat(MAX_NOTES_CHARS + 10));
    expect(useGameStore.getState().notes).toHaveLength(MAX_NOTES_CHARS);
  });
});

describe('錯誤訊息（friendlyError）', () => {
  it('依錯誤種類給玩家看得懂的說明', async () => {
    const { friendlyError } = await import('@/lib/game/messages');
    expect(friendlyError(new RateLimitStop('quota'))).toContain('今日額度用完');
    expect(friendlyError(new RateLimitStop('busy'))).toContain('稍後再試');
    expect(friendlyError(new ApiError('INVALID_SEALED', 'x'))).toContain('回首頁開始新的一局');
    expect(friendlyError(new ApiError('LLM_INVALID_OUTPUT', 'AI 回覆格式不對'))).toBe(
      'AI 回覆格式不對',
    );
    expect(friendlyError(new Error('boom'))).toBe('發生錯誤，請再試一次。');
  });
});
