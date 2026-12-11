/**
 * 精選案件（data/cases/<difficulty>/*.json），只在後端讀取。
 * 用靜態 import 而不是讀檔：部署時案件一定會被打包，不必設定檔案追蹤。
 * 新增案件時，在下面的 RAW_CASES 加一行。
 */
import easy01 from '@/data/cases/easy/easy-01.json';
import easy02 from '@/data/cases/easy/easy-02.json';
import easy03 from '@/data/cases/easy/easy-03.json';
import easy04 from '@/data/cases/easy/easy-04.json';
import hard01 from '@/data/cases/hard/hard-01.json';
import hard02 from '@/data/cases/hard/hard-02.json';
import hard03 from '@/data/cases/hard/hard-03.json';
import hard04 from '@/data/cases/hard/hard-04.json';
import normal01 from '@/data/cases/normal/normal-01.json';
import normal02 from '@/data/cases/normal/normal-02.json';
import normal03 from '@/data/cases/normal/normal-03.json';
import normal04 from '@/data/cases/normal/normal-04.json';
import { AppError } from '@/lib/errors';
import { CaseFileSchema } from './schemas';
import type { CaseFile, CaseSummary, Difficulty } from './types';

const RAW_CASES: unknown[] = [
  easy01,
  easy02,
  easy03,
  easy04,
  normal01,
  normal02,
  normal03,
  normal04,
  hard01,
  hard02,
  hard03,
  hard04,
];

let cache: CaseFile[] | null = null;

/** 全部精選案件（第一次使用時以 Zod 驗證；格式錯誤是開發時的錯，直接丟出）。 */
export function allCuratedCases(): CaseFile[] {
  if (!cache) {
    cache = RAW_CASES.map((raw, index) => {
      const parsed = CaseFileSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`精選案件第 ${index + 1} 份格式不符：${parsed.error.message}`);
      }
      return parsed.data;
    });
  }
  return cache;
}

/** 選關卡用的摘要：逐欄挑選，只取 publicInfo 的欄位，不含任何劇透。 */
export function toCaseSummary(caseFile: CaseFile): CaseSummary {
  return {
    id: caseFile.id,
    difficulty: caseFile.difficulty,
    title: caseFile.publicInfo.title,
    setting: caseFile.publicInfo.setting,
    victimName: caseFile.publicInfo.victim.name,
    ...(caseFile.stars !== undefined ? { stars: caseFile.stars } : {}),
  };
}

export function listCases(difficulty: Difficulty): CaseSummary[] {
  return allCuratedCases()
    .filter((c) => c.difficulty === difficulty)
    .map(toCaseSummary);
}

/** 依編號載入；不存在時丟 BAD_REQUEST。回傳複本，避免呼叫端改到快取。 */
export function loadCase(caseId: string): CaseFile {
  const found = allCuratedCases().find((c) => c.id === caseId);
  if (!found) throw new AppError('BAD_REQUEST', '找不到這個案件');
  return structuredClone(found);
}
