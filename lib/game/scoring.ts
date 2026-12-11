/**
 * 評分（SPEC 第 7 節，純函式）：
 * 兇手錯 0 分；兇手對 60 分＋其餘必答項目平分 30 分
 * ＋剩餘提問（必答項目全對才給，最多 +10）－提示扣分＋困難版共犯答對（含正確答出「沒有共犯」）+10，夾在 0～100。
 * 審問中沒有戳破任何關鍵謊言時最高 89 分（拿不到 S），避免不調查直接猜也能高分。
 */
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import type { AccuseParts, Difficulty, Grade, ScoreItem } from '@/lib/case/types';

export const BASE_SCORE = 60;
export const PARTS_SCORE = 30;
export const MAX_QUESTION_BONUS = 10;
export const ACCOMPLICE_BONUS = 10;
/** 沒戳破任何關鍵謊言時的分數上限（A 級最高分） */
export const NO_LIE_BROKEN_CAP = 89;

const PART_LABEL = { evidence: '關鍵證物', motive: '動機', method: '手法' } as const;

export interface ScoreInput {
  difficulty: Difficulty;
  parts: AccuseParts;
  questionsLeft: number;
  hintsUsed: number;
  /** 審問中戳破的關鍵謊言數（來自推理回顧） */
  liesBroken: number;
}

export interface ScoreResult {
  score: number;
  grade: Grade;
  /** 得分明細（揭曉畫面顯示） */
  breakdown: ScoreItem[];
}

export function gradeFor(score: number): Grade {
  if (score >= 90) return 'S';
  if (score >= 75) return 'A';
  if (score >= 60) return 'B';
  return 'C';
}

export function scoreAccusation(input: ScoreInput): ScoreResult {
  const { difficulty, parts, questionsLeft, hintsUsed, liesBroken } = input;
  if (!parts.culprit) {
    return { score: 0, grade: 'C', breakdown: [{ label: '兇手指認錯誤', points: 0 }] };
  }
  const config = DIFFICULTY_CONFIG[difficulty];
  const breakdown: ScoreItem[] = [{ label: '指認出兇手', points: BASE_SCORE }];
  const others = config.accuseRequires.filter((field) => field !== 'culprit');
  const share = others.length > 0 ? PARTS_SCORE / others.length : 0;
  for (const field of others) {
    breakdown.push({
      label: `${PART_LABEL[field]}${parts[field] ? '正確' : '錯誤'}`,
      points: parts[field] ? share : 0,
    });
  }
  const allRight = others.every((field) => parts[field]);
  const bonus = Math.min(Math.max(questionsLeft, 0), MAX_QUESTION_BONUS);
  if (bonus > 0) {
    breakdown.push(
      allRight
        ? { label: `剩餘提問 ${questionsLeft} 次`, points: bonus }
        : { label: '剩餘提問（必答項目全對才加分）', points: 0 },
    );
  }
  if (hintsUsed > 0 && config.hintPenalty > 0) {
    breakdown.push({ label: `使用提示 ${hintsUsed} 次`, points: -hintsUsed * config.hintPenalty });
  }
  if (parts.accomplice !== undefined) {
    breakdown.push({
      label: parts.accomplice ? '共犯判斷正確' : '共犯判斷錯誤',
      points: parts.accomplice ? ACCOMPLICE_BONUS : 0,
    });
  }

  const raw = Math.round(breakdown.reduce((sum, item) => sum + item.points, 0));
  let score = Math.min(100, Math.max(0, raw));
  // 明細加總要等於最後分數
  if (raw !== score)
    breakdown.push({ label: raw > 100 ? '分數上限 100' : '分數下限 0', points: score - raw });
  if (liesBroken === 0 && score > NO_LIE_BROKEN_CAP) {
    breakdown.push({
      label: `沒有當面戳破任何關鍵謊言（最高 ${NO_LIE_BROKEN_CAP} 分）`,
      points: NO_LIE_BROKEN_CAP - score,
    });
    score = NO_LIE_BROKEN_CAP;
  }
  return { score, grade: gradeFor(score), breakdown };
}
