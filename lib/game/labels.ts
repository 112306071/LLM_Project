import { DIFFICULTY_CONFIG, type AccuseField } from '@/lib/case/difficulty';
import type { Difficulty } from '@/lib/case/types';

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: '簡單',
  normal: '普通',
  hard: '困難',
};

export const DIFFICULTY_TAGLINE: Record<Difficulty, string> = {
  easy: '兇手只有一處破綻，找到對應的證物就能戳破。（1～3 星）',
  normal: '兩處矛盾，嫌疑人之間會互相懷疑，思路更多變。（4～6 星）',
  hard: '三處矛盾、可能有共犯，證物更多、推理鏈更長。（7～10 星）',
};

const ACCUSE_LABEL: Record<AccuseField, string> = {
  culprit: '兇手',
  evidence: '關鍵證物',
  motive: '動機',
  method: '手法',
};

/**
 * 首頁與簡報用的難度規則摘要，例：「4 位嫌疑人・提問 20 次・提示 3 次」。
 * hasAccomplice：簡報時傳入這個案件有沒有共犯；首頁不傳，困難版顯示「可能有共犯」。
 */
export function difficultyRules(difficulty: Difficulty, hasAccomplice?: boolean): string[] {
  const c = DIFFICULTY_CONFIG[difficulty];
  const accomplice =
    hasAccomplice === undefined
      ? c.hasAccomplice
        ? c.accompliceOptional
          ? '（可能有 1 名共犯）'
          : '（含 1 名共犯）'
        : ''
      : hasAccomplice
        ? '（含 1 名共犯）'
        : '';
  const mayHaveAccomplice = hasAccomplice ?? c.hasAccomplice;
  return [
    `${c.suspectCount} 位嫌疑人${accomplice}`,
    `提問 ${c.maxQuestions} 次`,
    c.hints > 0
      ? `提示 ${c.hints} 次${c.hintPenalty > 0 ? `（每次 −${c.hintPenalty} 分）` : ''}`
      : '沒有提示',
    `結案要答：${c.accuseRequires.map((f) => ACCUSE_LABEL[f]).join('＋')}`,
    ...(mayHaveAccomplice ? ['共犯的謊言全被證物戳破後，可能會為了自保交出供詞'] : []),
  ];
}
