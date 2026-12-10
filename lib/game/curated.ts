/** 前端載入精選案件（/api/case/load，SPEC 6.1）。 */
import type { CaseImages, PublicCase } from '@/lib/case/types';
import { postJson, type PostJson } from './api';

export interface LoadedCase {
  sealed: string;
  publicCase: PublicCase;
  images: CaseImages | null;
}

export function loadCuratedCase(caseId: string, post: PostJson = postJson): Promise<LoadedCase> {
  return post<LoadedCase>('/api/case/load', { caseId });
}

/** 改版前（v1.11 之前）開始的精選案件存檔：加密的案件沒有調查點，要重新開始才有。 */
export function isOutdatedCuratedSave(
  caseSource: string | undefined,
  publicCase: Pick<PublicCase, 'spots'> | undefined,
): boolean {
  return (
    caseSource === 'curated' && publicCase !== undefined && (publicCase.spots ?? []).length === 0
  );
}
