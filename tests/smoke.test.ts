import { describe, expect, it } from 'vitest';
import { APP_TITLE } from '@/lib/constants';

describe('smoke', () => {
  it('測試環境與路徑別名可用', () => {
    expect(APP_TITLE).toBe('審問室');
  });
});
