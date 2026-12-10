import { DIFFICULTY_CONFIG, type AccuseField } from '@/lib/case/difficulty';
import type { Difficulty } from '@/lib/case/types';

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: '簡單',
  normal: '普通',
  hard: '困難',
};

export const DIFFICULTY_TAGLINE: Record<Difficulty, string> = {
  easy: '兇手的不在場證明有一處漏洞，找到對應的證物就能戳破。',
  normal: '兇手會說謊並把嫌疑推給別人，要找出兩處矛盾。',
  hard: '兇手有共犯互相作證，三處矛盾分散在兩人的證詞裡。',
};

const ACCUSE_LABEL: Record<AccuseField, string> = {
  culprit: '兇手',
  evidence: '關鍵證物',
  motive: '動機',
  method: '手法',
};

/** 首頁與簡報用的難度規則摘要，例：「4 位嫌疑人・提問 30 次・提示 3 次」 */
export function difficultyRules(difficulty: Difficulty): string[] {
  const c = DIFFICULTY_CONFIG[difficulty];
  return [
    `${c.suspectCount} 位嫌疑人${c.hasAccomplice ? '（含 1 名共犯）' : ''}`,
    `提問 ${c.maxQuestions} 次`,
    c.hints > 0
      ? `提示 ${c.hints} 次${c.hintPenalty > 0 ? `（每次 −${c.hintPenalty} 分）` : ''}`
      : '沒有提示',
    `結案要答：${c.accuseRequires.map((f) => ACCUSE_LABEL[f]).join('＋')}`,
    ...(c.hasAccomplice ? ['共犯的謊言全被證物戳破後，可能會為了自保交出供詞'] : []),
  ];
}
