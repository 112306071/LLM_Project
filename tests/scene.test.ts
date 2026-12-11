import { describe, expect, it, vi } from 'vitest';
import { POST as investigateRoute } from '@/app/api/investigate/route';
import { nextHintStep } from '@/lib/case/hint';
import { investigate } from '@/lib/case/investigate';
import { checkSpots, checkStructure } from '@/lib/case/pipeline/structural';
import { seal } from '@/lib/case/seal';
import { toPublicCase } from '@/lib/case/toPublicCase';
import type { CaseFile } from '@/lib/case/types';
import { AppError } from '@/lib/errors';
import { isOutdatedCuratedSave } from '@/lib/game/curated';
import { buildReview, howToGet } from '@/lib/game/review';
import { applyInvestigation, migrateSave, newCaseState } from '@/lib/game/store';
import { easyCase } from './fixtures/easyCase';
import { legacyCase } from './fixtures/legacyCases';

/** 「林家洋樓的那一夜」：s3 抽屜藏私人帳本（c4，也能問太太），s7 字紙簍藏借據（c3，只能在現場找到）；
 *  關鍵證物配電箱紀錄（c1）要問女傭，走廊（s5）是指向她的線頭 */
const lin = (): CaseFile => legacyCase('easy-01');

describe('調查現場（investigate.ts，SPEC 6.8）', () => {
  it('回傳這個調查點的描述與證物（只有公開欄位）', () => {
    const caseFile = lin();
    const result = investigate(caseFile, 's3');
    expect(result.spot).toEqual({
      id: 's3',
      name: '書桌抽屜',
      description: caseFile.spots?.find((s) => s.id === 's3')?.description,
    });
    const clue = caseFile.clues.find((c) => c.id === 'c4');
    expect(result.clue).toEqual({ id: 'c4', name: clue?.name, description: clue?.description });
  });

  it('沒有證物的調查點回傳 clue: null', () => {
    expect(investigate(lin(), 's4').clue).toBeNull();
  });

  it('不帶出真相、其他調查點或證物的內部欄位', () => {
    const caseFile = lin();
    const text = JSON.stringify(investigate(caseFile, 's7'));
    expect(text).not.toContain(caseFile.truth.motive);
    expect(text).not.toContain(caseFile.truth.method);
    for (const key of ['isRedHerring', 'pointsToSuspectId', 'unlock', 'truth', 'lies']) {
      expect(text).not.toContain(`"${key}"`);
    }
    for (const other of caseFile.spots ?? []) {
      if (other.id !== 's7') expect(text).not.toContain(other.description);
    }
  });

  it('找不到調查點時丟 BAD_REQUEST', () => {
    expect(() => investigate(lin(), 's99')).toThrow(AppError);
    expect(() => investigate(easyCase, 's1')).toThrow(/找不到這個調查點/);
  });

  it('/api/investigate：sealed 進、調查結果出；調查點不存在回 400', async () => {
    vi.stubEnv('CASE_SECRET', 'test-secret-for-scene-tests-0123456789');
    const sealed = seal(lin());
    const call = (body: unknown) =>
      investigateRoute(
        new Request('http://localhost/api/investigate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
    const ok = await call({ sealed, spotId: 's3' });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { spot: { name: string }; clue: { id: string } | null };
    expect(body.spot.name).toBe('書桌抽屜');
    expect(body.clue?.id).toBe('c4');
    const missing = await call({ sealed, spotId: 'nope' });
    expect(missing.status).toBe(400);
    vi.unstubAllEnvs();
  });
});

describe('PublicCase.spots', () => {
  it('只有 id 與名稱，看不到描述與藏了什麼', () => {
    const caseFile = lin();
    const publicCase = toPublicCase(caseFile);
    expect(publicCase.spots).toEqual(caseFile.spots?.map(({ id, name }) => ({ id, name })));
    const text = JSON.stringify(publicCase);
    for (const spot of caseFile.spots ?? []) expect(text).not.toContain(spot.description);
    expect(text).not.toContain('clueId');
  });

  it('沒有調查點的案件給空陣列', () => {
    expect(toPublicCase(easyCase).spots).toEqual([]);
  });
});

describe('調查點的結構檢查（checkSpots）', () => {
  it('精選案件通過；放在調查點的證物可以沒有 unlock', () => {
    const caseFile = lin();
    expect(caseFile.clues.find((c) => c.id === 'c3')?.unlock).toBeUndefined();
    expect(checkStructure(caseFile).errors).toEqual([]);
  });

  it('沒有 unlock 又不在調查點的證物不合格', () => {
    const caseFile = lin();
    caseFile.spots = caseFile.spots?.filter((s) => s.clueId !== 'c3');
    expect(checkStructure(caseFile).errors.join()).toMatch(/c3.*沒有設定 unlock，也沒有放在調查點/);
  });

  it('數量、重複 id、不存在的證物、同一證物放兩處、初始證物', () => {
    const caseFile = lin();
    const hallway = caseFile.spots?.find((s) => s.id === 's3');
    if (!hallway) throw new Error('fixture');
    caseFile.spots = [
      hallway,
      { ...hallway, name: '重複' },
      { id: 's8', name: '不存在', description: '…', clueId: 'c99' },
    ];
    const errors = checkSpots(caseFile).join('\n');
    expect(errors).toMatch(/4～7 個（現在 3 個）/);
    expect(errors).toMatch(/id 重複/);
    expect(errors).toMatch(/c99」不存在/);
    expect(errors).toMatch(/同一項證物放在多個調查點/);
    const withInitial = lin();
    withInitial.spots?.push({ id: 's9', name: '初始證物', description: '…', clueId: 'c2' });
    expect(checkSpots(withInitial).join()).toMatch(/已經是初始公開/);
  });

  it('簡單版：動機等補充證物都要在現場找得到（關鍵證物可以要問）', () => {
    expect(checkSpots(lin())).toEqual([]);
    const caseFile = lin();
    caseFile.spots = caseFile.spots?.map((s) =>
      s.clueId === 'c4' ? { ...s, clueId: undefined } : s,
    );
    expect(checkSpots(caseFile).join()).toMatch(/c4 還需要審問/);
  });

  it('普通版：至少 1 項關鍵證物不必審問', () => {
    const caseFile = legacyCase('normal-02');
    expect(checkSpots(caseFile)).toEqual([]);
    caseFile.spots = caseFile.spots?.map((s) =>
      s.clueId === 'c2' ? { ...s, clueId: undefined } : s,
    );
    expect(checkSpots(caseFile).join()).toMatch(/至少要有 1 項關鍵證物不必審問/);
  });

  it('沒有調查點的案件（舊格式、M11 之前的 AI 案件）不檢查', () => {
    expect(checkStructure(easyCase).errors).toEqual([]);
  });
});

describe('提示與推理回顧指向調查點', () => {
  it('關鍵證物在現場時，提示叫玩家去調查；要問的就提示問誰', () => {
    const empty = { sealed: 'x', unlockedClueIds: [], notes: '' };
    expect(nextHintStep(lin(), empty).kind).toBe('ask');
    expect(nextHintStep(lin(), empty).text).toMatch(/^試著問問陳秀蘭/);
    // 普通「第三幕的空位」：c1 要問舞台監督、c2 錄音帶在控制室
    expect(nextHintStep(legacyCase('normal-02'), empty, () => 0.99)).toEqual({
      kind: 'search',
      text: '去調查現場的「控制室」，仔細看看那裡有什麼。',
    });
  });

  it('取得方法寫出調查點；兩條路都能拿到的也寫出可以問誰', () => {
    const caseFile = lin();
    const byId = (id: string) => caseFile.clues.find((c) => c.id === id)!;
    expect(howToGet(caseFile, byId('c3'))).toBe('調查現場的「字紙簍」');
    expect(howToGet(caseFile, byId('c4'))).toMatch(/^調查現場的「書桌抽屜」（或問王美玲：/);
    expect(howToGet(caseFile, byId('c1'))).toMatch(/^問陳秀蘭：/);
    const review = buildReview(caseFile, {
      unlockedClueIds: [],
      questionsBySuspect: {},
      presentations: [],
    });
    expect(review.idealPath[0]).toMatch(/^問陳秀蘭：.*取得「配電箱紀錄」$/);
    const normal = legacyCase('normal-02');
    const normalPath = buildReview(normal, {
      unlockedClueIds: [],
      questionsBySuspect: {},
      presentations: [],
    }).idealPath;
    expect(normalPath.some((step) => /^調查現場的「控制室」.*取得「排練錄音帶」$/.test(step))).toBe(
      true,
    );
    expect(review.missedClues.find((c) => c.id === 'c3')?.howToGet).toBe('調查現場的「字紙簍」');
  });
});

describe('調查的遊戲狀態（store.ts）', () => {
  const result = (clue: { id: string; name: string; description: string } | null) => ({
    spot: { id: 's5', name: '走廊與後樓梯', description: '樓梯口有個配電箱。' },
    clue,
  });

  it('記下調查結果，找到的證物加入並標「新」；同一項證物不重複', () => {
    const state = { investigations: {}, unlockedClues: [], newClueIds: [] };
    const clue = { id: 'c1', name: '配電箱紀錄', description: '…' };
    const once = applyInvestigation(state, 's5', result(clue));
    expect(once).toEqual({
      investigations: { s5: { description: '樓梯口有個配電箱。', clueId: 'c1' } },
      unlockedClues: [clue],
      newClueIds: ['c1'],
    });
    const again = applyInvestigation({ ...once, newClueIds: [] }, 's5', result(clue));
    expect(again.unlockedClues).toHaveLength(1);
    expect(again.newClueIds).toEqual([]);
  });

  it('沒有證物的地點只記描述', () => {
    const state = { investigations: {}, unlockedClues: [], newClueIds: [] };
    expect(applyInvestigation(state, 's4', result(null))).toEqual({
      investigations: { s4: { description: '樓梯口有個配電箱。' } },
      unlockedClues: [],
      newClueIds: [],
    });
  });

  it('有調查點的案件從現場開始，並帶入圖上的位置', () => {
    const publicCase = toPublicCase(lin());
    const area = { x: 1, y: 2, w: 3, h: 4 };
    const state = newCaseState('S', publicCase, 'curated', {
      portraits: {},
      spots: { s1: area },
    });
    expect(state.roomView).toBe('scene');
    expect(state.spotAreas).toEqual({ s1: area });
    expect(state.investigations).toEqual({});
    expect(newCaseState('S', toPublicCase(easyCase), 'ai').roomView).toBe('chat');
  });

  it('舊存檔（v1）升級時補上 spots 與新欄位', () => {
    const { spots: _drop, ...oldPublicCase } = toPublicCase(easyCase);
    void _drop;
    const migrated = migrateSave({ phase: 'investigating', publicCase: oldPublicCase }, 1);
    expect(migrated.publicCase?.spots).toEqual([]);
    expect(migrated.roomView).toBe('chat');
    expect(migrated.investigations).toEqual({});
    expect(migrated.phase).toBe('investigating');
  });

  it('v2 存檔的剩餘提問超過新上限 → 降到上限；沒超過的不動', () => {
    const publicCase = toPublicCase(easyCase);
    expect(migrateSave({ publicCase, questionsLeft: 27 }, 2).questionsLeft).toBe(20);
    expect(migrateSave({ publicCase, questionsLeft: 5 }, 2).questionsLeft).toBe(5);
    expect(migrateSave({ publicCase, questionsLeft: 27 }, 3).questionsLeft).toBe(27);
  });
});

describe('改版前的精選案件存檔（curated.ts）', () => {
  it('精選案件沒有調查點 → 要提示重新開始；AI 案件與新存檔不提示', () => {
    expect(isOutdatedCuratedSave('curated', { spots: [] })).toBe(true);
    expect(isOutdatedCuratedSave('curated', {} as { spots: [] })).toBe(true);
    expect(isOutdatedCuratedSave('curated', { spots: [{ id: 's1', name: '書桌' }] })).toBe(false);
    expect(isOutdatedCuratedSave('ai', { spots: [] })).toBe(false);
    expect(isOutdatedCuratedSave(undefined, undefined)).toBe(false);
  });
});
