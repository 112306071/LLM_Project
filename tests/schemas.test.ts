import { describe, expect, it } from 'vitest';
import {
  DIFFICULTIES,
  DIFFICULTY_CONFIG,
  innocentCount,
  requiredSecretHolders,
} from '@/lib/case/difficulty';
import { CaseFileSchema } from '@/lib/case/schemas';
import { easyCase } from './fixtures/easyCase';

describe('CaseFileSchema', () => {
  it('手寫的 easy 範例案件通過 schema', () => {
    const result = CaseFileSchema.safeParse(easyCase);
    expect(result.success, result.error?.message).toBe(true);
  });

  it('缺欄位或型別錯誤時不通過', () => {
    const withoutTruth: Record<string, unknown> = { ...easyCase };
    delete withoutTruth.truth;
    expect(CaseFileSchema.safeParse(withoutTruth).success).toBe(false);
    expect(CaseFileSchema.safeParse({ ...easyCase, difficulty: 'insane' }).success).toBe(false);
    expect(
      CaseFileSchema.safeParse({
        ...easyCase,
        publicInfo: {
          ...easyCase.publicInfo,
          victim: { ...easyCase.publicInfo.victim, age: '66' },
        },
      }).success,
    ).toBe(false);
  });

  it('空白字串不算有內容', () => {
    expect(
      CaseFileSchema.safeParse({
        ...easyCase,
        publicInfo: { ...easyCase.publicInfo, title: '   ' },
      }).success,
    ).toBe(false);
  });
});

describe('DIFFICULTY_CONFIG', () => {
  it('三種難度都有設定，數值符合 SPEC 第 4 節', () => {
    expect(DIFFICULTIES).toEqual(['easy', 'normal', 'hard']);
    expect(DIFFICULTY_CONFIG.easy).toMatchObject({
      suspectCount: 4,
      keyContradictions: 1,
      redHerrings: 1,
      maxQuestions: 20,
      hints: 3,
      hintPenalty: 0,
      hasAccomplice: false,
      freeKeyClues: 0,
      supportCluesInScene: true,
    });
    expect(DIFFICULTY_CONFIG.normal).toMatchObject({
      suspectCount: 4,
      keyContradictions: 2,
      redHerrings: 2,
      maxQuestions: 16,
      hints: 3,
      hintPenalty: 5,
      hasAccomplice: false,
      freeKeyClues: 1,
      supportCluesInScene: false,
    });
    expect(DIFFICULTY_CONFIG.hard).toMatchObject({
      suspectCount: 5,
      keyContradictions: 3,
      redHerrings: 3,
      maxQuestions: 15,
      hints: 1,
      hintPenalty: 10,
      hasAccomplice: true,
      accompliceOptional: true,
      secretHolders: 3,
      freeKeyClues: 1,
    });
    expect(DIFFICULTY_CONFIG.easy.stars).toEqual([1, 3]);
    expect(DIFFICULTY_CONFIG.normal.stars).toEqual([4, 6]);
    expect(DIFFICULTY_CONFIG.hard.stars).toEqual([7, 10]);
  });

  it('有秘密的無辜者人數：簡單 1、普通 2、困難 3', () => {
    expect(innocentCount(DIFFICULTY_CONFIG.hard)).toBe(3);
    expect(requiredSecretHolders(DIFFICULTY_CONFIG.hard)).toBe(3);
    expect(requiredSecretHolders(DIFFICULTY_CONFIG.easy)).toBe(1);
    expect(requiredSecretHolders(DIFFICULTY_CONFIG.normal)).toBe(2);
  });
});
