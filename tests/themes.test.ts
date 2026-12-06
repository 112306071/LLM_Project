import { describe, expect, it } from 'vitest';
import { HISTORICAL_THEMES, MODERN_THEMES, pickTheme, THEMES } from '@/lib/case/themes';

describe('主題清單', () => {
  it('舊時代與現代各半，且不重複', () => {
    expect(HISTORICAL_THEMES.length).toBe(MODERN_THEMES.length);
    expect(new Set(THEMES).size).toBe(THEMES.length);
  });

  it('pickTheme 涵蓋整份清單的頭尾', () => {
    expect(pickTheme(() => 0)).toBe(THEMES[0]);
    expect(pickTheme(() => 0.9999)).toBe(THEMES[THEMES.length - 1]);
  });
});
