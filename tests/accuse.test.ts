import { beforeEach, describe, expect, it, vi } from 'vitest';
import { llmJson } from '@/lib/ai/llm';
import { accuse, AccuseRequestSchema, programComment, type AccuseRequest } from '@/lib/case/accuse';
import { judgeSystemPrompt } from '@/lib/case/prompts/judge';
import { NO_ACCOMPLICE, type AccuseProgress } from '@/lib/case/types';
import { buildProgress } from '@/lib/game/progress';
import { buildReview } from '@/lib/game/review';
import { gradeFor, NO_LIE_BROKEN_CAP, scoreAccusation } from '@/lib/game/scoring';
import type { ChatMessage } from '@/lib/game/store';
import { easyCase } from './fixtures/easyCase';
import { legacyCase } from './fixtures/legacyCases';

vi.mock('@/lib/ai/llm', () => ({ llmJson: vi.fn() }));
const llmMock = vi.mocked(llmJson);
beforeEach(() => llmMock.mockReset());

const noProgress: AccuseProgress = {
  unlockedClueIds: [],
  questionsBySuspect: {},
  presentations: [],
};
/** 照範例流程：解鎖配電箱紀錄並拿去戳破管家 */
const solvedProgress: AccuseProgress = {
  unlockedClueIds: ['c2', 'c3', 'c1'],
  questionsBySuspect: { maid: 1, butler: 1 },
  presentations: [{ suspectId: 'butler', clueId: 'c1', brokeLie: true }],
};

function request(overrides: Partial<AccuseRequest> = {}): AccuseRequest {
  return AccuseRequestSchema.parse({
    sealed: 'SEALED',
    culpritId: 'butler',
    evidenceClueId: 'c1',
    stats: { questionsLeft: 0, hintsUsed: 0 },
    progress: noProgress,
    ...overrides,
  });
}

describe('評分（scoring.ts，SPEC 第 7 節）', () => {
  const score = (
    input: Omit<Parameters<typeof scoreAccusation>[0], 'liesBroken'> & { liesBroken?: number },
  ) => scoreAccusation({ liesBroken: 1, ...input });
  const total = (items: { points: number }[]) => items.reduce((sum, i) => sum + i.points, 0);

  it('兇手錯 → 0 分 C，不管其他項目', () => {
    expect(
      score({
        difficulty: 'easy',
        parts: { culprit: false, evidence: true },
        questionsLeft: 30,
        hintsUsed: 0,
      }),
    ).toMatchObject({ score: 0, grade: 'C' });
  });

  it('簡單：60＋證物 30＋剩餘提問（最多 10）；提示不扣分', () => {
    const base = { difficulty: 'easy' as const, hintsUsed: 3 };
    expect(
      score({ ...base, parts: { culprit: true, evidence: true }, questionsLeft: 25 }).score,
    ).toBe(100);
    expect(
      score({ ...base, parts: { culprit: true, evidence: true }, questionsLeft: 4 }).score,
    ).toBe(94);
    expect(
      score({ ...base, parts: { culprit: true, evidence: false }, questionsLeft: 0 }).score,
    ).toBe(60);
  });

  it('必答項目沒有全對 → 剩餘提問不加分', () => {
    const result = score({
      difficulty: 'easy',
      parts: { culprit: true, evidence: false },
      questionsLeft: 20,
      hintsUsed: 0,
    });
    expect(result.score).toBe(60);
    expect(result.breakdown).toContainEqual({ label: '剩餘提問（必答項目全對才加分）', points: 0 });
  });

  it('普通：動機 30；提示每次 −5', () => {
    const parts = { culprit: true, motive: true };
    expect(score({ difficulty: 'normal', parts, questionsLeft: 5, hintsUsed: 0 }).score).toBe(95);
    expect(score({ difficulty: 'normal', parts, questionsLeft: 5, hintsUsed: 2 }).score).toBe(85);
  });

  it('困難：動機 15＋手法 15＋共犯 +10，上限 100', () => {
    const base = { difficulty: 'hard' as const, hintsUsed: 0 };
    expect(
      score({ ...base, parts: { culprit: true, motive: true, method: false }, questionsLeft: 3 })
        .score,
    ).toBe(75);
    expect(
      score({
        ...base,
        parts: { culprit: true, motive: true, method: false, accomplice: true },
        questionsLeft: 3,
      }).score,
    ).toBe(85);
    const perfect = score({
      ...base,
      parts: { culprit: true, motive: true, method: true, accomplice: true },
      questionsLeft: 12,
    });
    expect(perfect.score).toBe(100);
    expect(perfect.breakdown.at(-1)).toEqual({ label: '分數上限 100', points: -10 });
  });

  it('沒有戳破任何關鍵謊言 → 最高 89 分（A），拿不到 S', () => {
    const lucky = score({
      difficulty: 'hard',
      parts: { culprit: true, motive: true, method: true, accomplice: true },
      questionsLeft: 12,
      hintsUsed: 0,
      liesBroken: 0,
    });
    expect(lucky).toMatchObject({ score: NO_LIE_BROKEN_CAP, grade: 'A' });
    // 本來就沒到 89 分的不受影響
    expect(
      score({
        difficulty: 'easy',
        parts: { culprit: true, evidence: false },
        questionsLeft: 0,
        hintsUsed: 0,
        liesBroken: 0,
      }).score,
    ).toBe(60);
  });

  it('得分明細加總等於分數', () => {
    const cases = [
      {
        difficulty: 'easy' as const,
        parts: { culprit: true, evidence: true },
        questionsLeft: 7,
        hintsUsed: 1,
      },
      {
        difficulty: 'normal' as const,
        parts: { culprit: true, motive: true },
        questionsLeft: 0,
        hintsUsed: 2,
      },
      {
        difficulty: 'hard' as const,
        parts: { culprit: true, motive: true, method: true, accomplice: true },
        questionsLeft: 9,
        hintsUsed: 0,
        liesBroken: 0,
      },
      {
        difficulty: 'normal' as const,
        parts: { culprit: false, motive: true },
        questionsLeft: 9,
        hintsUsed: 0,
      },
    ];
    for (const input of cases) {
      const result = score(input);
      expect(total(result.breakdown)).toBe(result.score);
    }
  });

  it('等級：S ≥ 90、A ≥ 75、B ≥ 60', () => {
    expect([100, 90, 89, 75, 74, 60, 59, 0].map(gradeFor)).toEqual([
      'S',
      'S',
      'A',
      'A',
      'B',
      'B',
      'C',
      'C',
    ]);
  });
});

describe('審問紀錄（progress.ts）', () => {
  it('統計每人提問次數與出示證物的結果', () => {
    const conversations: Record<string, ChatMessage[]> = {
      butler: [
        { role: 'player', content: '在哪？', at: 1 },
        { role: 'suspect', content: '廚房', brokeLie: false, at: 1 },
        { role: 'player', content: '', presentedClueId: 'c1', at: 2 },
        { role: 'suspect', content: '記錯了', brokeLie: true, at: 2 },
      ],
      maid: [
        { role: 'player', content: '停電？', at: 3 },
        { role: 'suspect', content: '有', brokeLie: false, at: 3 },
        { role: 'system', content: '取得新證物：配電箱紀錄', at: 3 },
      ],
    };
    expect(buildProgress(conversations, [{ id: 'c2' }, { id: 'c1' }])).toEqual({
      unlockedClueIds: ['c2', 'c1'],
      questionsBySuspect: { butler: 2, maid: 1 },
      presentations: [{ suspectId: 'butler', clueId: 'c1', brokeLie: true }],
    });
  });
});

describe('推理回顧（review.ts）', () => {
  it('什麼都沒做：矛盾全未完成、列出漏掉的證物與取得方法', () => {
    const review = buildReview(easyCase, noProgress);
    expect(review.contradictions).toEqual([
      expect.objectContaining({
        id: 'k1',
        liarId: 'butler',
        clueFound: false,
        presentedToLiar: false,
        lieBroken: false,
      }),
    ]);
    expect(review.missedClues.map((c) => c.id)).toEqual(['c1', 'c4']);
    expect(review.missedClues[0].howToGet).toBe(`問陳秀蘭：${easyCase.clues[0].unlock?.condition}`);
  });

  it('照範例流程破案：找到、質問、戳破都打勾', () => {
    const review = buildReview(easyCase, {
      unlockedClueIds: ['c2', 'c3', 'c1'],
      questionsBySuspect: { nephew: 4 },
      presentations: [
        { suspectId: 'maid', clueId: 'c1', brokeLie: false },
        { suspectId: 'butler', clueId: 'c1', brokeLie: true },
      ],
    });
    expect(review.contradictions[0]).toMatchObject({
      clueFound: true,
      presentedToLiar: true,
      lieBroken: true,
    });
    expect(review.missedClues.map((c) => c.id)).toEqual(['c4']);
    expect(review.redHerrings).toEqual([
      expect.objectContaining({ id: 'c3', targetId: 'nephew', questionsSpentOnTarget: 4 }),
    ]);
    const nephew = easyCase.suspects.find((s) => s.id === 'nephew')!;
    expect(review.redHerrings[0].explanation).toContain(nephew.secret!.content);
  });

  it('出示給錯的人不算質問到說謊者', () => {
    const review = buildReview(easyCase, {
      unlockedClueIds: ['c1'],
      questionsBySuspect: {},
      presentations: [{ suspectId: 'wife', clueId: 'c1', brokeLie: false }],
    });
    expect(review.contradictions[0]).toMatchObject({ clueFound: true, presentedToLiar: false });
  });

  it('建議的破案順序：先解鎖、再質問、最後指認', () => {
    const { idealPath } = buildReview(easyCase, noProgress);
    expect(idealPath).toHaveLength(3);
    expect(idealPath[0]).toMatch(/^問陳秀蘭：.+ → 取得「配電箱紀錄」$/);
    expect(idealPath[1]).toContain('把「配電箱紀錄」拿給周德明看，戳破「');
    expect(idealPath[2]).toBe('指認兇手周德明');
  });

  it('困難案件：每個矛盾都有一步，最後指認兇手與共犯', () => {
    const hard = legacyCase('hard-01');
    const review = buildReview(hard, noProgress);
    expect(review.contradictions.map((c) => c.liarId)).toEqual(['chemist', 'chemist', 'son']);
    expect(review.idealPath.at(-1)).toMatch(/^指認兇手.+與共犯.+$/);
    expect(review.redHerrings.every((r) => r.targetId === 'wife')).toBe(true);
    const wife = hard.suspects.find((s) => s.id === 'wife')!;
    expect(review.redHerrings[0].explanation).toContain(wife.secret!.content);
    expect(review.redHerrings[1].explanation).toBe('它也指向張玉蘭，原因同上。');
  });
});

describe('結案（accuse.ts）', () => {
  it('簡單：兇手＋關鍵證物都對，不呼叫大模型', async () => {
    const result = await accuse(
      easyCase,
      request({ stats: { questionsLeft: 12, hintsUsed: 1 }, progress: solvedProgress }),
    );
    expect(llmMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      correct: true,
      parts: { culprit: true, evidence: true },
      score: 100,
      grade: 'S',
    });
    expect(result.parts).not.toHaveProperty('motive');
    expect(result.reveal.truth.culpritId).toBe('butler');
    expect(result.reveal).not.toHaveProperty('puzzleType');
    expect(result.reveal.suspectsReveal.find((s) => s.id === 'butler')?.lies[0]).toContain(
      '實際上',
    );
    expect(result.scoreBreakdown.reduce((sum, i) => sum + i.points, 0)).toBe(100);
    expect(result.judgeComment).toContain('戳破了他的謊言');

    // 同樣的答案但沒在審問中戳破謊言 → 最高 A
    const guessed = await accuse(easyCase, request({ stats: { questionsLeft: 12, hintsUsed: 0 } }));
    expect(guessed).toMatchObject({ score: NO_LIE_BROKEN_CAP, grade: 'A' });
    expect(guessed.judgeComment).toContain('配電箱紀錄');
  });

  it('有推理類型與星等時，揭曉資料帶上它們', async () => {
    const result = await accuse(
      { ...easyCase, puzzleType: 'alibi', stars: 2 },
      request({ progress: solvedProgress }),
    );
    expect(result.reveal).toMatchObject({ puzzleType: 'alibi', stars: 2 });
  });

  it('簡單：誤導證物不是關鍵證物；兇手錯 0 分', async () => {
    const wrongEvidence = await accuse(easyCase, request({ evidenceClueId: 'c3' }));
    expect(wrongEvidence).toMatchObject({
      correct: true,
      parts: { evidence: false },
      score: 60,
      grade: 'B',
    });
    expect(wrongEvidence.judgeComment).toContain('撕碎的借據');
    const wrongCulprit = await accuse(easyCase, request({ culpritId: 'nephew' }));
    expect(wrongCulprit).toMatchObject({ correct: false, score: 0, grade: 'C' });
    expect(wrongCulprit.judgeComment).toContain('周德明');
  });

  it('簡單：沒選證物或兇手不在名單 → BAD_REQUEST', async () => {
    await expect(accuse(easyCase, request({ evidenceClueId: undefined }))).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(accuse(easyCase, request({ culpritId: 'ghost' }))).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('普通：要寫動機，由大模型判定；只採用動機', async () => {
    const normal = legacyCase('normal-01');
    await expect(
      accuse(normal, request({ culpritId: 'partner', evidenceClueId: undefined })),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    llmMock.mockResolvedValueOnce({
      data: { motive: true, method: true, comment: '不錯。' },
      usage: [],
    });
    const result = await accuse(
      normal,
      request({
        culpritId: 'partner',
        evidenceClueId: undefined,
        motive: '怕被揭發',
        stats: { questionsLeft: 3, hintsUsed: 1 },
      }),
    );
    expect(result.parts).toEqual({ culprit: true, motive: true });
    expect(result.score).toBe(60 + 30 + 3 - 5);
    expect(result.judgeComment).toBe('不錯。');
    expect(llmMock.mock.calls[0][0]).toBe('big');
    const system = llmMock.mock.calls[0][1][0].content;
    expect(system).toContain(normal.truth.motive);
    expect(system).toContain('動機：「怕被揭發」');
    expect(system).toContain('method 一律填 false');
  });

  it('困難：動機、手法、共犯都要答（共犯可以答「無」）', async () => {
    const hard = legacyCase('hard-01');
    await expect(
      accuse(hard, request({ culpritId: 'son', evidenceClueId: undefined, motive: 'm' })),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    llmMock.mockResolvedValueOnce({
      data: { motive: true, method: false, comment: '手法不對。' },
      usage: [],
    });
    const result = await accuse(
      hard,
      request({
        culpritId: 'son',
        evidenceClueId: undefined,
        motive: 'm',
        method: 'x',
        accompliceId: 'chemist',
      }),
    );
    expect(result.parts).toEqual({ culprit: true, motive: true, method: false, accomplice: true });
    expect(result.score).toBe(60 + 15 + 10);
    expect(result.reveal.truth.accompliceId).toBe('chemist');

    llmMock.mockResolvedValueOnce({
      data: { motive: false, method: false, comment: '差一點。' },
      usage: [],
    });
    const saidNone = await accuse(
      hard,
      request({
        culpritId: 'son',
        evidenceClueId: undefined,
        motive: 'm',
        method: 'x',
        accompliceId: NO_ACCOMPLICE,
      }),
    );
    expect(saidNone.parts.accomplice).toBe(false);
    expect(saidNone.scoreBreakdown).toContainEqual({ label: '共犯判斷錯誤', points: 0 });

    // 沒填共犯、或把兇手本人填成共犯：要求重答
    for (const accompliceId of [undefined, 'son', 'nobody']) {
      await expect(
        accuse(
          hard,
          request({
            culpritId: 'son',
            evidenceClueId: undefined,
            motive: 'm',
            method: 'x',
            accompliceId,
          }),
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    }
  });

  it('困難版沒有共犯的案件：答「無」才算對，答了某人算錯', async () => {
    const base = legacyCase('hard-01');
    const solo = { ...base, truth: { ...base.truth, accompliceId: undefined } };
    const ask = (accompliceId: string) =>
      request({ culpritId: 'son', evidenceClueId: undefined, motive: 'm', method: 'x', accompliceId });

    llmMock.mockResolvedValueOnce({ data: { motive: true, method: true, comment: '好。' }, usage: [] });
    const right = await accuse(solo, ask(NO_ACCOMPLICE));
    expect(right.parts.accomplice).toBe(true);
    expect(right.scoreBreakdown).toContainEqual({ label: '共犯判斷正確', points: 10 });

    llmMock.mockResolvedValueOnce({ data: { motive: true, method: true, comment: '好。' }, usage: [] });
    const wrong = await accuse(solo, ask('chemist'));
    expect(wrong.parts.accomplice).toBe(false);
  });

  it('簡單、普通不問共犯', async () => {
    const result = await accuse(easyCase, request({ progress: solvedProgress }));
    expect(result.parts.accomplice).toBeUndefined();
  });

  it('剩餘提問以難度上限為準（避免前端送超過的數字）', async () => {
    const result = await accuse(
      easyCase,
      request({ stats: { questionsLeft: 100, hintsUsed: 0 }, progress: solvedProgress }),
    );
    expect(result.score).toBe(100);
  });

  it('簡單版講評：有當面戳破謊言時給予肯定', () => {
    const review = buildReview(easyCase, {
      ...noProgress,
      presentations: [{ suspectId: 'butler', clueId: 'c1', brokeLie: true }],
    });
    expect(
      programComment(easyCase, { evidenceClueId: 'c1' }, { culprit: true, evidence: true }, review),
    ).toContain('戳破了他的謊言');
  });

  it('判定 prompt 包含真相與玩家答案', () => {
    const prompt = judgeSystemPrompt({
      culpritName: '周德明',
      truthMotive: 'M',
      truthMethod: 'X',
      accusedName: '林志遠',
      culpritCorrect: false,
      asks: { motive: true, method: true },
      playerMotive: '',
      playerMethod: '用刀',
      review: buildReview(easyCase, noProgress),
    });
    expect(prompt).toContain('指認的兇手：林志遠（錯誤）');
    expect(prompt).toContain('動機：「（沒寫）」');
    expect(prompt).toContain('手法：「用刀」');
    expect(prompt).toContain('戳破的關鍵謊言：0 / 1');
  });
});
