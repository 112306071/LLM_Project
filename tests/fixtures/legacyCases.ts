import { CaseFileSchema } from '@/lib/case/schemas';
import type { CaseFile } from '@/lib/case/types';
import easy01 from './cases/easy-01.json';
import hard01 from './cases/hard-01.json';
import normal01 from './cases/normal-01.json';
import normal02 from './cases/normal-02.json';

/**
 * v1.16 以前的精選案件（v1.17 重寫劇本前的版本），固定下來給依賴具體內容的邏輯測試用，
 * 精選案件之後怎麼改寫都不會影響這些測試。
 */
const LEGACY = {
  'easy-01': easy01,
  'normal-01': normal01,
  'normal-02': normal02,
  'hard-01': hard01,
} as const;

export function legacyCase(id: keyof typeof LEGACY): CaseFile {
  return CaseFileSchema.parse(structuredClone(LEGACY[id]));
}
