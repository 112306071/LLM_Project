/**
 * 建議問題（SPEC 8-5，純函式）：給不知道從何問起的玩家幾個可以直接點的問題。
 * 拿到的證物排在前面（「關於〔證物〕你知道什麼？」），其餘是每位嫌疑人都適用的基本問題；
 * 已經問過這位嫌疑人的問題不再出現。
 */
import type { PublicClue } from '@/lib/case/types';

/** 一次最多顯示幾個建議 */
export const MAX_SUGGESTIONS = 4;
/** 其中最多幾個是證物問題 */
export const MAX_CLUE_SUGGESTIONS = 2;

export function basicQuestions(victimName: string): string[] {
  return [
    '案發當晚你在哪裡、做了什麼？',
    `你最後一次見到${victimName}是什麼時候？`,
    `你和${victimName}是什麼關係？最近有沒有起過衝突？`,
    `${victimName}最近在煩惱什麼嗎？`,
    '當晚你有沒有注意到什麼奇怪的事？',
    '你覺得誰最可疑？為什麼？',
  ];
}

export function clueQuestion(clue: Pick<PublicClue, 'name'>): string {
  return `關於「${clue.name}」，你知道些什麼？`;
}

export interface SuggestionInput {
  victimName: string;
  /** 已取得的證物（依取得順序，新的在後） */
  clues: Pick<PublicClue, 'id' | 'name'>[];
  /** 已經問過這位嫌疑人的問題 */
  askedQuestions: string[];
}

export function suggestQuestions({ victimName, clues, askedQuestions }: SuggestionInput): string[] {
  const asked = new Set(askedQuestions.map((q) => q.trim()));
  const fresh = (q: string) => !asked.has(q);
  // 新拿到的證物最可能是玩家想問的
  const aboutClues = [...clues]
    .reverse()
    .map(clueQuestion)
    .filter(fresh)
    .slice(0, MAX_CLUE_SUGGESTIONS);
  const basics = basicQuestions(victimName).filter(fresh);
  return [...aboutClues, ...basics].slice(0, MAX_SUGGESTIONS);
}
