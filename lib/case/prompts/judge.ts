import type { CaseReview } from '../types';

/** 結案判定（SPEC 附錄 B6）：對照真相，判斷玩家的動機／手法有沒有抓到重點，並寫講評。 */
export interface JudgeContext {
  culpritName: string;
  accompliceName?: string;
  truthMotive: string;
  truthMethod: string;
  accusedName: string;
  culpritCorrect: boolean;
  /** 這個難度要回答的項目 */
  asks: { motive: boolean; method: boolean };
  playerMotive?: string;
  playerMethod?: string;
  review: CaseReview;
}

export function judgeSystemPrompt(ctx: JudgeContext): string {
  const caught = ctx.review.contradictions.filter((c) => c.lieBroken).length;
  const total = ctx.review.contradictions.length;
  const answers = [
    ctx.asks.motive ? `動機：「${ctx.playerMotive?.trim() || '（沒寫）'}」` : '',
    ctx.asks.method ? `手法：「${ctx.playerMethod?.trim() || '（沒寫）'}」` : '',
  ].filter(Boolean);

  return `你是推理遊戲的結案判官，用繁體中文評判玩家的推理。案件已經結束，講評可以提到真相。

真相：
- 兇手：${ctx.culpritName}${ctx.accompliceName ? `；共犯：${ctx.accompliceName}` : ''}
- 動機：${ctx.truthMotive}
- 手法：${ctx.truthMethod}

玩家的推理：
- 指認的兇手：${ctx.accusedName}（${ctx.culpritCorrect ? '正確' : '錯誤'}）
${answers.map((a) => `- ${a}`).join('\n')}
- 審問中戳破的關鍵謊言：${caught} / ${total}

判定規則：
1. 抓到核心原因就算對，不需要字字相同；方向錯誤、籠統到套用在誰身上都成立（例如只寫「有仇」「為了錢」但說不出是什麼事）或沒寫，就算錯。
2. ${ctx.asks.motive ? '判斷動機。' : 'motive 一律填 false。'}${ctx.asks.method ? '判斷手法。' : 'method 一律填 false。'}
3. comment 寫 2～3 句：先肯定做對的地方，再點出漏掉或錯的地方；語氣像資深警探，不要說教。

只輸出 JSON，格式如下：
{
  "motive": "（true 或 false）",
  "method": "（true 或 false）",
  "comment": "（講評）"
}`;
}

export function judgeUserPrompt(): string {
  return '請判定並講評。';
}
