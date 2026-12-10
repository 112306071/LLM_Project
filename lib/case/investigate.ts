/**
 * 調查現場（SPEC 6.8，純程式，不呼叫 AI）：回傳一個調查點的描述與藏在那裡的證物。
 * 只挑白名單欄位，不帶出其他調查點或真相的任何部分。
 */
import { z } from 'zod';
import { AppError } from '@/lib/errors';
import type { CaseFile, PublicClue } from './types';

export const InvestigateRequestSchema = z.object({
  sealed: z.string().min(1).max(500_000),
  spotId: z.string().trim().min(1).max(60),
});
export type InvestigateRequest = z.infer<typeof InvestigateRequestSchema>;

export interface InvestigateResult {
  spot: { id: string; name: string; description: string };
  clue: PublicClue | null;
}

export function investigate(caseFile: CaseFile, spotId: string): InvestigateResult {
  const spot = caseFile.spots?.find((s) => s.id === spotId);
  if (!spot) throw new AppError('BAD_REQUEST', '找不到這個調查點');
  const clue = spot.clueId ? caseFile.clues.find((c) => c.id === spot.clueId) : undefined;
  return {
    spot: { id: spot.id, name: spot.name, description: spot.description },
    clue: clue ? { id: clue.id, name: clue.name, description: clue.description } : null,
  };
}
