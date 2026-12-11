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
  hard: '三處矛盾、證物更多、推理鏈更長，可能有共犯，也可能沒有。（7～10 星）',
};

const ACCUSE_LABEL: Record<AccuseField, string> = {
  culprit: '兇手',
  evidence: '關鍵證物',
  motive: '動機',
  method: '手法',
};

/**
 * 首頁與簡報用的難度規則摘要，例：「4 位嫌疑人・提問 20 次・提示 3 次」。
 * 困難版不透露這一案有沒有共犯（SPEC 6.9）：一律寫「可能有，也可能沒有」，結案時要回答。
 */
export function difficultyRules(difficulty: Difficulty): string[] {
  const c = DIFFICULTY_CONFIG[difficulty];
  const mayHaveAccomplice = c.hasAccomplice || c.accompliceOptional;
  const accomplice = mayHaveAccomplice ? '（可能有 1 名共犯，也可能沒有）' : '';
  return [
    `${c.suspectCount} 位嫌疑人${accomplice}`,
    `提問 ${c.maxQuestions} 次`,
    c.hints > 0
      ? `提示 ${c.hints} 次${c.hintPenalty > 0 ? `（每次 −${c.hintPenalty} 分）` : ''}`
      : '沒有提示',
    `結案要答：${c.accuseRequires.map((f) => ACCUSE_LABEL[f]).join('＋')}${mayHaveAccomplice ? '＋共犯（沒有就選「無」）' : ''}`,
    ...(mayHaveAccomplice ? ['如果有共犯，他的謊言全被證物戳破後，可能會為了自保交出供詞'] : []),
  ];
}
