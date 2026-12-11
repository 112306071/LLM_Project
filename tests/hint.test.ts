import { beforeEach, describe, expect, it, vi } from 'vitest';
import { llmJson } from '@/lib/ai/llm';
import {
  giveHint,
  hintCandidates,
  HintRequestSchema,
  nextHintStep,
  type HintRequest,
} from '@/lib/case/hint';
import { hintSystemPrompt, hintUserPrompt } from '@/lib/case/prompts/hint';
import { toPublicCase } from '@/lib/case/toPublicCase';
import { AppError } from '@/lib/errors';
import { newCaseState, useGameStore } from '@/lib/game/store';
import { easyCase } from './fixtures/easyCase';
import { legacyCase } from './fixtures/legacyCases';

vi.mock('@/lib/ai/llm', () => ({ llmJson: vi.fn() }));
const llmMock = vi.mocked(llmJson);
beforeEach(() => llmMock.mockReset());

function request(overrides: Partial<HintRequest> = {}): HintRequest {
  return HintRequestSchema.parse({ sealed: 'S', unlockedClueIds: ['c2', 'c3'], ...overrides });
}

describe('提示的下一步（nextHintStep）', () => {
  it('關鍵證物還沒拿到 → 去問誰、問什麼（不說證物內容）', () => {
    const step = nextHintStep(easyCase, request());
    expect(step.kind).toBe('ask');
    expect(step.text).toMatch(/^試著問問陳秀蘭：/);
    expect(step.text).not.toContain('偵探問到');
    expect(step.text).not.toContain('20:50');
  });

  it('拿到了但還沒質問 → 對照證物與證詞', () => {
    const step = nextHintStep(easyCase, request({ unlockedClueIds: ['c2', 'c3', 'c1'] }));
    expect(step.kind).toBe('compare');
    expect(step.text).toContain('「配電箱紀錄」');
    expect(step.text).toContain('周德明');
  });

  it('矛盾都戳破了 → 補動機線索，最後提示去指認', () => {
    const broken = {
      questionsBySuspect: {},
      presentations: [{ suspectId: 'butler', clueId: 'c1', brokeLie: true }],
    };
    const motive = nextHintStep(
      easyCase,
      request({ unlockedClueIds: ['c2', 'c3', 'c1'], progress: broken }),
    );
    expect(motive).toEqual({
      kind: 'motive',
      text: `問王美玲：${easyCase.clues[3].unlock?.condition}，也許能補上動機或手法。`,
    });
    const done = nextHintStep(
      easyCase,
      request({ unlockedClueIds: ['c2', 'c3', 'c1', 'c4'], progress: broken }),
    );
    expect(done.kind).toBe('accuse');
  });

  it('每個還沒戳破的矛盾各有一個下一步，隨機挑一個（不照固定順序）', () => {
    const hard = legacyCase('hard-01');
    const candidates = hintCandidates(hard, request({ unlockedClueIds: [] }));
    expect(candidates.map((c) => c.kind)).toEqual(['ask', 'search', 'ask']);
    expect(nextHintStep(hard, request({ unlockedClueIds: [] }), () => 0)).toEqual(candidates[0]);
    expect(nextHintStep(hard, request({ unlockedClueIds: [] }), () => 0.5)).toEqual(candidates[1]);
    expect(nextHintStep(hard, request({ unlockedClueIds: [] }), () => 0.999)).toEqual(
      candidates[2],
    );
    const seen = new Set(
      Array.from({ length: 60 }, () => nextHintStep(hard, request({ unlockedClueIds: [] })).text),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it('還沒找到證物的線優先：拿到證物、只差對照的矛盾排在後面', () => {
    const hard = legacyCase('hard-01');
    // c1 拿到了（只差對照）；c2、c3 還沒找到
    const withC1 = request({ unlockedClueIds: ['c1'] });
    expect(hintCandidates(hard, withC1).map((c) => c.kind)).toEqual(['compare', 'search', 'ask']);
    for (const r of [0, 0.4, 0.99]) {
      expect(nextHintStep(hard, withC1, () => r).kind).not.toBe('compare');
    }
    // 證物都拿到了，才提示對照
    const all = request({ unlockedClueIds: ['c1', 'c2', 'c3'] });
    expect(nextHintStep(hard, all, () => 0.5).kind).toBe('compare');
  });

  it('戳破的矛盾不再出現在候選裡', () => {
    const hard = legacyCase('hard-01');
    const progress = {
      questionsBySuspect: {},
      presentations: [{ suspectId: 'chemist', clueId: 'c2', brokeLie: true }],
    };
    const candidates = hintCandidates(hard, request({ unlockedClueIds: ['c2'], progress }));
    expect(candidates.map((c) => c.kind)).toEqual(['ask', 'ask']);
  });

  it('不會指向共犯的供詞（等於說出誰是共犯）', () => {
    const hard = legacyCase('hard-01');
    const confession = hard.clues.find((c) => c.unlock?.whenCracked)!;
    const presentations = hard.truth.keyContradictions.map((k) => ({
      suspectId: k.suspectId,
      clueId: k.clueIds[0],
      brokeLie: true,
    }));
    const keyClueIds = hard.truth.keyContradictions.flatMap((k) => k.clueIds);
    const candidates = hintCandidates(
      hard,
      request({ unlockedClueIds: keyClueIds, progress: { questionsBySuspect: {}, presentations } }),
    );
    expect(candidates.length).toBeGreaterThan(0);
    for (const step of candidates) {
      expect(step.text).not.toContain(confession.name);
      expect(step.text).not.toContain('台階');
    }
  });
});

describe('giveHint', () => {
  it('大模型只看到下一步，看不到真相', async () => {
    llmMock.mockResolvedValueOnce({
      data: { hint: '女傭那晚下樓時，廚房是什麼樣子？' },
      usage: [],
    });
    const result = await giveHint(easyCase, request({ notes: '管家說燈都開著' }));
    expect(result.hint).toBe('女傭那晚下樓時，廚房是什麼樣子？');
    const [tier, messages] = llmMock.mock.calls[0];
    expect(tier).toBe('big');
    const all = messages.map((m) => m.content).join('\n');
    expect(all).not.toContain(easyCase.truth.motive);
    expect(all).not.toContain(easyCase.truth.method);
    expect(all).not.toContain('兇手是');
    expect(all).toContain('管家說燈都開著');
  });

  it('模型指認兇手 → 改用程式寫好的提示', async () => {
    llmMock.mockResolvedValueOnce({ data: { hint: '兇手就是周德明。' }, usage: [] });
    const result = await giveHint(easyCase, request());
    expect(result.hint).toBe(nextHintStep(easyCase, request()).text);
  });

  it('AI 忙碌或格式錯誤 → 改用程式寫好的提示，不讓玩家白等', async () => {
    llmMock.mockRejectedValueOnce(new AppError('RATE_LIMITED', 'busy', { retryAfterSec: 30 }));
    expect((await giveHint(easyCase, request())).hint).toMatch(/^試著問問陳秀蘭/);
    llmMock.mockRejectedValueOnce(new AppError('LLM_INVALID_OUTPUT', 'bad'));
    expect((await giveHint(easyCase, request())).hint).toMatch(/^試著問問陳秀蘭/);
  });

  it('提示 prompt 要求不說出兇手', () => {
    expect(hintSystemPrompt()).toContain('不可以說出誰是兇手');
    expect(hintUserPrompt({ kind: 'ask', text: 'X' }, '  ')).toContain('偵探的筆記：（沒有）');
  });
});

describe('提示次數（store.addHint）', () => {
  it('扣提示次數、記下提示；用完就不再加', () => {
    useGameStore.setState(newCaseState('S', toPublicCase(easyCase), 'curated'));
    const { addHint } = useGameStore.getState();
    for (const hint of ['一', '二', '三', '四']) addHint(hint);
    expect(useGameStore.getState()).toMatchObject({
      hints: ['一', '二', '三'],
      hintsLeft: 0,
      hintsUsed: 3,
    });
  });
});
