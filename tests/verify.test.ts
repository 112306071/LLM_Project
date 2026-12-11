import { beforeEach, describe, expect, it, vi } from 'vitest';
import { llmJson } from '@/lib/ai/llm';
import {
  judgeSolve,
  judgeTrivial,
  resolveSuspectId,
  solveAnswerSchema,
  TRIVIAL_CONFIDENCE,
  trivialGuessSchema,
  verifyCase,
  type SolveAnswer,
} from '@/lib/case/pipeline/verify';
import { verifySolveSystemPrompt } from '@/lib/case/prompts/verifySolve';
import { verifyTrivialSystemPrompt } from '@/lib/case/prompts/verifyTrivial';
import { easyCase } from './fixtures/easyCase';
import { legacyCase } from './fixtures/legacyCases';

vi.mock('@/lib/ai/llm', () => ({ llmJson: vi.fn() }));
const llmMock = vi.mocked(llmJson);

const solve = (overrides: Partial<SolveAnswer> = {}): SolveAnswer => ({
  culpritId: 'butler',
  accompliceId: null,
  motive: '挪用貨款被發現',
  method: '用紙鎮重擊',
  reasoning: '配電箱紀錄和管家的說法矛盾。',
  ...overrides,
});

function mockAnswers(...answers: unknown[]) {
  for (const data of answers) llmMock.mockResolvedValueOnce({ data, usage: [] });
}

beforeEach(() => llmMock.mockReset());

describe('judgeSolve / judgeTrivial', () => {
  it('兇手對才通過有解檢查，答案摘要用名字', () => {
    const passed = judgeSolve(easyCase, solve());
    expect(passed.passed).toBe(true);
    expect(passed.answer).toContain('兇手：周德明');
    expect(judgeSolve(easyCase, solve({ culpritId: 'nephew' })).passed).toBe(false);
  });

  it('困難版還要猜中共犯', () => {
    const hard = legacyCase('hard-01');
    const right = { culpritId: 'son', accompliceId: 'chemist' };
    expect(judgeSolve(hard, solve(right)).passed).toBe(true);
    expect(judgeSolve(hard, solve({ ...right, accompliceId: 'butler' })).passed).toBe(false);
    expect(judgeSolve(hard, solve({ ...right, accompliceId: null })).passed).toBe(false);
  });

  it('只看初始資料就高信心猜中兇手 → 太簡單', () => {
    const guess = (culpritId: string, confidence: number) => ({
      culpritId,
      confidence,
      reasoning: 'r',
    });
    expect(judgeTrivial(easyCase, guess('butler', TRIVIAL_CONFIDENCE)).passed).toBe(false);
    expect(judgeTrivial(easyCase, guess('butler', 0.69)).passed).toBe(true);
    expect(judgeTrivial(easyCase, guess('nephew', 0.95)).passed).toBe(true);
  });
});

describe('嫌疑人 id 對應', () => {
  it('id、姓名、帶括號的姓名都對應回 id', () => {
    expect(resolveSuspectId(easyCase, 'butler')).toBe('butler');
    expect(resolveSuspectId(easyCase, '周德明')).toBe('butler');
    expect(resolveSuspectId(easyCase, ' butler（周德明） ')).toBe('butler');
  });

  it('對應不到的值原樣保留', () => {
    expect(resolveSuspectId(easyCase, '郑某')).toBe('郑某');
  });

  it('schema 把姓名轉成 id，不在名單內的 id 判為格式錯誤', () => {
    const schema = solveAnswerSchema(easyCase);
    const ok = schema.safeParse({ ...solve(), culpritId: '周德明' });
    expect(ok.success && ok.data.culpritId).toBe('butler');
    const bad = schema.safeParse({ ...solve(), culpritId: 'nobody' });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].message).toContain('butler');
  });

  it('困難版沒有共犯時，accompliceId 填 null 也通過；有共犯時必須是嫌疑人 id', () => {
    const withAccomplice = legacyCase('hard-01');
    const noAccomplice = {
      ...withAccomplice,
      truth: { ...withAccomplice.truth, accompliceId: undefined },
    };
    const culpritId = withAccomplice.truth.culpritId;
    expect(
      solveAnswerSchema(noAccomplice).safeParse({ ...solve(), culpritId, accompliceId: null })
        .success,
    ).toBe(true);
    expect(
      solveAnswerSchema(withAccomplice).safeParse({ ...solve(), culpritId, accompliceId: null })
        .success,
    ).toBe(false);
  });

  it('不太簡單檢查的 schema 也一樣檢查 id', () => {
    const schema = trivialGuessSchema(easyCase);
    const ok = schema.safeParse({ culpritId: '周德明', confidence: '0.5', reasoning: '猜的' });
    expect(ok.success && ok.data).toMatchObject({ culpritId: 'butler', confidence: 0.5 });
    expect(schema.safeParse({ culpritId: 'x', confidence: 0.5, reasoning: '猜的' }).success).toBe(
      false,
    );
  });

  it('prompt 列出有效 id 清單', () => {
    expect(verifySolveSystemPrompt(easyCase)).toContain('butler（周德明）');
    expect(verifyTrivialSystemPrompt(easyCase)).toContain('butler（周德明）');
  });
});

describe('verifyCase', () => {
  it('三步都通過', async () => {
    mockAnswers(solve(), { culpritId: 'nephew', confidence: 0.6, reasoning: 'r' });
    const steps: string[] = [];
    const outcome = await verifyCase(easyCase, (s) => steps.push(s));
    expect(outcome.passed).toBe(true);
    expect(outcome.feedback).toEqual([]);
    expect(steps).toEqual(['structural', 'solvable', 'notTrivial']);
    expect(outcome.verification.notTrivial).toEqual({
      passed: true,
      guessedCulpritId: 'nephew',
      confidence: 0.6,
    });
    expect(llmMock).toHaveBeenCalledTimes(2);
  });

  it('結構檢查失敗就不呼叫 AI', async () => {
    const broken = structuredClone(easyCase);
    broken.truth.culpritId = 'ghost';
    const outcome = await verifyCase(broken);
    expect(outcome.passed).toBe(false);
    expect(outcome.feedback.every((f) => f.startsWith('結構檢查：'))).toBe(true);
    expect(llmMock).not.toHaveBeenCalled();
  });

  it('偵探推錯兇手 → 不通過，也不跑第三步', async () => {
    mockAnswers(solve({ culpritId: 'nephew' }));
    const outcome = await verifyCase(easyCase);
    expect(outcome.passed).toBe(false);
    expect(outcome.feedback[0]).toContain('有解檢查未通過');
    expect(outcome.feedback[0]).toContain('林志遠');
    expect(llmMock).toHaveBeenCalledTimes(1);
  });

  it('太簡單 → 不通過並附上建議', async () => {
    mockAnswers(solve(), { culpritId: 'butler', confidence: 0.9, reasoning: 'r' });
    const outcome = await verifyCase(easyCase);
    expect(outcome.passed).toBe(false);
    expect(outcome.feedback[0]).toContain('太簡單');
  });
});

describe('驗證 prompt 不洩漏答案', () => {
  const hard = legacyCase('hard-01');

  it('有解檢查只給證詞與證物，不給真相欄位', () => {
    const prompt = verifySolveSystemPrompt(hard);
    expect(prompt).not.toContain(hard.truth.motive);
    expect(prompt).not.toContain(hard.truth.method);
    for (const s of hard.suspects) {
      for (const action of s.actualActions) expect(prompt).not.toContain(action);
      for (const lie of s.lies) expect(prompt).not.toContain(lie.truth);
      if (s.secret) expect(prompt).not.toContain(s.secret.content);
    }
    expect(prompt).not.toMatch(/isRedHerring|pointsToSuspectId|兇手是/);
    // 所有證物（含需要審問才能取得的）都要給
    for (const c of hard.clues) expect(prompt).toContain(c.description);
  });

  it('不太簡單檢查只給初始公開的證物與基本資料', () => {
    const prompt = verifyTrivialSystemPrompt(hard);
    for (const c of hard.clues) {
      if (c.initiallyAvailable) expect(prompt).toContain(c.description);
      else expect(prompt).not.toContain(c.description);
    }
    for (const s of hard.suspects) expect(prompt).not.toContain(s.publicStory);
  });
});
