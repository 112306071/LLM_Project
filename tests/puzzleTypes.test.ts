import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import {
  buildPuzzleSpec,
  MOTIVE_THEMES,
  PUZZLE_POOL,
  PUZZLE_TYPE_LABEL,
  pickPuzzleSpec,
  starRequirements,
} from '@/lib/case/puzzleTypes';
import { PUZZLE_TYPES } from '@/lib/case/schemas';
import type { PuzzleType } from '@/lib/case/types';

/** 依序回傳給定的值，用完再從頭。 */
function sequence(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}

/** 把 [0, 1) 切成 n 份，依序回傳每份的中點。 */
function sweep(n: number): number[] {
  return Array.from({ length: n }, (_, i) => (i + 0.5) / n);
}

describe('pickPuzzleSpec', () => {
  it('每個難度抽得到池子裡的每一種類型，也抽得到範圍內的每一顆星', () => {
    for (const difficulty of DIFFICULTIES) {
      const [min, max] = DIFFICULTY_CONFIG[difficulty].stars;
      const types = new Set<string>();
      const stars = new Set<number>();
      for (const r of sweep(200)) {
        const spec = pickPuzzleSpec(difficulty, () => r);
        types.add(spec.puzzleType);
        stars.add(spec.stars);
        expect(spec.stars).toBeGreaterThanOrEqual(min);
        expect(spec.stars).toBeLessThanOrEqual(max);
        expect(PUZZLE_POOL[difficulty]).toContain(spec.puzzleType);
      }
      expect([...types].sort()).toEqual([...PUZZLE_POOL[difficulty]].sort());
      expect(stars.size).toBe(max - min + 1);
    }
  });

  it('random 回傳接近 1 的值也不會超出範圍', () => {
    const spec = pickPuzzleSpec('hard', () => 0.999999);
    expect(spec.stars).toBe(10);
    expect(spec.motive).toBe(MOTIVE_THEMES[MOTIVE_THEMES.length - 1]);
  });

  it('簡單、普通一定沒有共犯', () => {
    for (const r of sweep(50)) {
      expect(pickPuzzleSpec('easy', () => r).hasAccomplice).toBe(false);
      expect(pickPuzzleSpec('normal', () => r).hasAccomplice).toBe(false);
    }
  });

  it('困難：分工、機關一定有共犯，下毒、捷徑、排除法一定沒有，其他類型兩種都可能', () => {
    const pool = PUZZLE_POOL.hard;
    const pick = (type: PuzzleType, accompliceRoll: number) =>
      pickPuzzleSpec(
        'hard',
        sequence((pool.indexOf(type) + 0.5) / pool.length, 0, accompliceRoll, 0),
      );
    expect(pick('division', 0.9).hasAccomplice).toBe(true);
    expect(pick('device', 0.9).hasAccomplice).toBe(true);
    expect(pick('method', 0.1).hasAccomplice).toBe(false);
    expect(pick('route', 0.1).hasAccomplice).toBe(false);
    expect(pick('elimination', 0.1).hasAccomplice).toBe(false);
    expect(pick('blame', 0.1).hasAccomplice).toBe(true);
    expect(pick('blame', 0.9).hasAccomplice).toBe(false);
  });

  it('所有類型都有中文名稱，各難度池子沒有重複', () => {
    for (const type of PUZZLE_TYPES) expect(PUZZLE_TYPE_LABEL[type]).toBeTruthy();
    for (const difficulty of DIFFICULTIES) {
      const pool = PUZZLE_POOL[difficulty];
      expect(new Set(pool).size).toBe(pool.length);
    }
  });
});

describe('buildPuzzleSpec', () => {
  it('指定的類型與星等會被採用', () => {
    const spec = buildPuzzleSpec('hard', { puzzleType: 'route', stars: 9 });
    expect(spec).toMatchObject({ puzzleType: 'route', stars: 9, hasAccomplice: false });
  });

  it('星等超出範圍、或簡單版指定需要共犯的類型時丟錯', () => {
    expect(() => buildPuzzleSpec('easy', { stars: 5 })).toThrow('1～3');
    expect(() => buildPuzzleSpec('normal', { puzzleType: 'device' })).toThrow('需要共犯');
  });

  it('普通版也能指定池子以外但不需要共犯的類型', () => {
    expect(buildPuzzleSpec('normal', { puzzleType: 'route' }).hasAccomplice).toBe(false);
  });
});

describe('starRequirements', () => {
  it('同一難度裡，星等越高要求只增不減', () => {
    for (const difficulty of DIFFICULTIES) {
      const [min, max] = DIFFICULTY_CONFIG[difficulty].stars;
      for (let s = min; s < max; s++) {
        const a = starRequirements(difficulty, s);
        const b = starRequirements(difficulty, s + 1);
        expect(b.combinedContradictions).toBeGreaterThanOrEqual(a.combinedContradictions);
        expect(b.hiddenKeyClues).toBeGreaterThanOrEqual(a.hiddenKeyClues);
        expect(b.combinedContradictions + b.hiddenKeyClues).toBeGreaterThan(
          a.combinedContradictions + a.hiddenKeyClues,
        );
      }
    }
  });

  it('要合併證物的矛盾數不超過該難度的矛盾數；最低星不要求合併', () => {
    for (const difficulty of DIFFICULTIES) {
      const config = DIFFICULTY_CONFIG[difficulty];
      const [min, max] = config.stars;
      expect(starRequirements(difficulty, min).combinedContradictions).toBe(0);
      for (let s = min; s <= max; s++) {
        expect(starRequirements(difficulty, s).combinedContradictions).toBeLessThanOrEqual(
          config.keyContradictions,
        );
      }
    }
  });

  it('超出範圍的星等夾回範圍內', () => {
    expect(starRequirements('easy', 9)).toEqual(starRequirements('easy', 3));
    expect(starRequirements('hard', 1)).toEqual(starRequirements('hard', 7));
  });
  it('有共犯時證物要求降一級（共犯本身就增加難度），最低星也比沒共犯的少', () => {
    for (let s = 8; s <= 10; s++) {
      expect(starRequirements('hard', s, true)).toEqual(starRequirements('hard', s - 1));
    }
    const solo = starRequirements('hard', 7);
    const duo = starRequirements('hard', 7, true);
    expect(duo.combinedContradictions + duo.hiddenKeyClues).toBeLessThan(
      solo.combinedContradictions + solo.hiddenKeyClues,
    );
    expect(duo.hiddenKeyClues).toBeGreaterThanOrEqual(1);
  });
});

describe('共犯和星等無關', () => {
  it('困難版 7～10 星每一級都抽得到有共犯、也抽得到沒共犯', () => {
    const seen = new Map<number, Set<boolean>>();
    for (let i = 0; i < 2000; i++) {
      const spec = pickPuzzleSpec('hard');
      if (!seen.has(spec.stars)) seen.set(spec.stars, new Set());
      seen.get(spec.stars)?.add(spec.hasAccomplice);
    }
    for (let s = 7; s <= 10; s++) expect([...(seen.get(s) ?? [])].sort()).toEqual([false, true]);
  });
});
