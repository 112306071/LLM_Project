import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as listRoute } from '@/app/api/case/list/route';
import { POST as loadRoute } from '@/app/api/case/load/route';
import { DIFFICULTIES, DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { allCuratedCases, listCases, loadCase } from '@/lib/case/catalog';
import { curatedImages } from '@/lib/case/curatedImages';
import { checkStructure } from '@/lib/case/pipeline/structural';
import { starRequirements } from '@/lib/case/puzzleTypes';
import { unseal } from '@/lib/case/seal';
import { AppError } from '@/lib/errors';

const TEST_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';

function post(body: unknown): Request {
  return new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('精選案件', () => {
  const cases = allCuratedCases();

  it('每種難度剛好 4 份，id 不重複', () => {
    for (const d of DIFFICULTIES) {
      expect(cases.filter((c) => c.difficulty === d)).toHaveLength(4);
    }
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });

  it.each(cases.map((c) => [c.id, c] as const))('%s 通過結構檢查', (_id, caseFile) => {
    const result = checkStructure(caseFile);
    expect(result.errors).toEqual([]);
  });

  it.each(cases.map((c) => [c.id, c] as const))('%s 符合手寫案件的額外要求', (_id, c) => {
    // 簡報字數（SPEC：150～300 字）
    expect(c.publicInfo.briefing.length).toBeGreaterThanOrEqual(150);
    expect(c.publicInfo.briefing.length).toBeLessThanOrEqual(300);
    // 共犯的謊言也要能被證物戳破
    for (const s of c.suspects.filter((x) => x.isAccomplice)) {
      for (const lie of s.lies) expect(lie.breaksOnClueIds.length).toBeGreaterThan(0);
    }
    // 每位嫌疑人都有肖像描述；誤導線索的謊言可被誤導證物戳破
    for (const s of c.suspects) expect(c.imagePrompts.portraits[s.id]).toBeTruthy();
    const redHerrings = c.clues.filter((clue) => clue.isRedHerring);
    for (const rh of redHerrings) {
      const target = c.suspects.find((s) => s.id === rh.pointsToSuspectId);
      expect(target?.secret, `${rh.id} 指向的人要有秘密`).toBeTruthy();
      expect(target?.lies.some((l) => l.breaksOnClueIds.includes(rh.id))).toBe(true);
    }
    // 提問次數夠用：關鍵證物數不超過可提問次數的一半
    const keyClues = new Set(c.truth.keyContradictions.flatMap((k) => k.clueIds));
    expect(keyClues.size * 2).toBeLessThanOrEqual(DIFFICULTY_CONFIG[c.difficulty].maxQuestions);
  });

  it('12 份的推理類型互不相同，星等都在該難度的範圍內（SPEC 6.9）', () => {
    const types = cases.map((c) => c.puzzleType);
    expect(types.every(Boolean)).toBe(true);
    expect(new Set(types).size).toBe(cases.length);
    for (const c of cases) {
      const [min, max] = DIFFICULTY_CONFIG[c.difficulty].stars;
      expect(c.stars, c.id).toBeGreaterThanOrEqual(min);
      expect(c.stars, c.id).toBeLessThanOrEqual(max);
    }
  });

  it('困難版：有共犯的不會都擠在高星，簡報不透露有沒有共犯（SPEC 6.9）', () => {
    const hard = cases.filter((c) => c.difficulty === 'hard');
    const starsOf = (withAccomplice: boolean) =>
      hard.filter((c) => Boolean(c.truth.accompliceId) === withAccomplice).map((c) => c.stars ?? 0);
    for (const group of [starsOf(true), starsOf(false)]) {
      // 兩組都要同時出現在 7～8 星與 9～10 星
      expect(group.some((s) => s <= 8)).toBe(true);
      expect(group.some((s) => s >= 9)).toBe(true);
    }
    for (const c of hard) expect(c.publicInfo.briefing, c.id).not.toContain('共犯');
  });

  it('每份精選案件的證物結構都達到該星等的要求（和 AI 生成用同一張表，SPEC 6.9）', () => {
    for (const c of cases) {
      const req = starRequirements(c.difficulty, c.stars ?? 0, Boolean(c.truth.accompliceId));
      const combined = c.truth.keyContradictions.filter((k) => k.clueIds.length >= 2).length;
      const keyIds = new Set(c.truth.keyContradictions.flatMap((k) => k.clueIds));
      const hidden = c.clues.filter((cl) => keyIds.has(cl.id) && cl.unlock).length;
      expect(combined, c.id).toBeGreaterThanOrEqual(req.combinedContradictions);
      expect(hidden, c.id).toBeGreaterThanOrEqual(req.hiddenKeyClues);
    }
  });

  it.each(cases.map((c) => [c.id, c] as const))(
    '%s 每位有秘密的無辜者都找得到線索，共犯的供詞不寫出兇手的名字',
    (_id, c) => {
      const culprit = c.suspects.find((s) => s.isCulprit)!;
      for (const s of c.suspects.filter((x) => x.secret && !x.isCulprit && !x.isAccomplice)) {
        // 秘密要能被戳破：至少一條謊言連到某項證物
        expect(
          s.lies.some((l) => l.breaksOnClueIds.length > 0),
          `${s.id} 的秘密要有證物可以問出來`,
        ).toBe(true);
      }
      for (const clue of c.clues.filter((x) => x.unlock?.whenCracked)) {
        expect(clue.description).not.toContain(culprit.name);
      }
    },
  );

  it('easy 第 1 份沿用「林家洋樓的那一夜」', () => {
    expect(loadCase('easy-01').publicInfo.title).toBe('林家洋樓的那一夜');
  });

  it('列表只有公開摘要欄位', () => {
    for (const summary of listCases('hard')) {
      expect(Object.keys(summary).sort()).toEqual(
        ['difficulty', 'id', 'setting', 'stars', 'title', 'victimName'].sort(),
      );
    }
  });

  it('找不到案件時丟 BAD_REQUEST；回傳的是複本', () => {
    expect(() => loadCase('nope')).toThrow(AppError);
    const a = loadCase('easy-02');
    a.truth.culpritId = 'changed';
    expect(loadCase('easy-02').truth.culpritId).toBe('son');
  });
});

describe('精選案件事先畫好的圖（data/cases/images.json）', () => {
  it('每份案件都有現場圖與每位嫌疑人的頭像，檔案都在 public/ 裡', () => {
    for (const c of allCuratedCases()) {
      const images = curatedImages(c.id);
      expect(images?.scene, c.id).toBeDefined();
      expect(Object.keys(images?.portraits ?? {}).sort(), c.id).toEqual(
        c.suspects.map((s) => s.id).sort(),
      );
      for (const path of [images?.scene ?? '', ...Object.values(images?.portraits ?? {})]) {
        expect(existsSync(join(process.cwd(), 'public', path)), path).toBe(true);
      }
    }
  });

  it('每份案件都有 4～7 個調查點；圖上的位置都對應到存在的調查點，且至少一半在圖上', () => {
    for (const c of allCuratedCases()) {
      const spots = c.spots ?? [];
      expect(spots.length, c.id).toBeGreaterThanOrEqual(4);
      expect(spots.length, c.id).toBeLessThanOrEqual(7);
      const areas = curatedImages(c.id)?.spots ?? {};
      for (const spotId of Object.keys(areas)) {
        expect(
          spots.some((s) => s.id === spotId),
          `${c.id} ${spotId}`,
        ).toBe(true);
      }
      expect(Object.keys(areas).length * 2, c.id).toBeGreaterThanOrEqual(spots.length);
    }
  });

  it('不是精選案件就沒有圖', () => {
    expect(curatedImages('nope')).toBeUndefined();
  });
});

describe('/api/case/list、/api/case/load', () => {
  beforeEach(() => {
    vi.stubEnv('CASE_SECRET', TEST_SECRET);
    vi.stubEnv('NODE_ENV', 'production');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('list 回傳該難度的摘要', async () => {
    const res = await listRoute(post({ difficulty: 'normal' }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { cases: { id: string }[] };
    expect(body.cases.map((c) => c.id)).toEqual([
      'normal-01',
      'normal-02',
      'normal-03',
      'normal-04',
    ]);
  });

  it('list 的難度不合法時回 400 BAD_REQUEST', async () => {
    const res = await listRoute(post({ difficulty: 'impossible' }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('load 回傳 sealed 與 publicCase，回應中沒有任何真相', async () => {
    const res = await loadRoute(post({ caseId: 'hard-02' }));
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text) as { sealed: string; publicCase: { id: string } };
    expect(body.publicCase.id).toBe('hard-02');

    const full = loadCase('hard-02');
    expect(text).not.toContain(full.truth.motive);
    expect(text).not.toContain('culpritId');
    for (const s of full.suspects) {
      expect(text).not.toContain(s.publicStory);
      if (s.secret) expect(text).not.toContain(s.secret.content);
    }
    for (const c of full.clues.filter((x) => !x.initiallyAvailable)) {
      expect(text).not.toContain(c.description);
    }
    expect(unseal(body.sealed)).toEqual(full);
  });

  it('load 一併回傳事先畫好的圖', async () => {
    const res = await loadRoute(post({ caseId: 'easy-01' }));
    const body = (await res.json()) as {
      images: { scene: string; spots?: Record<string, unknown> } | null;
      publicCase: { spots: { id: string; name: string }[] };
    };
    expect(body.images?.scene).toBe('/cases/easy-01/scene.jpg');
    expect(Object.keys(body.images?.spots ?? {})).toContain('s5');
    expect(body.publicCase.spots.map((s) => s.id)).toContain('s5');
  });

  it('load 找不到案件時回 400', async () => {
    const res = await loadRoute(post({ caseId: 'nope' }));
    expect(res.status).toBe(400);
  });
});
