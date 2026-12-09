import type { Clue, Lie, PublicInfo, PublicSuspect, Suspect } from '../types';

/**
 * 組審問 prompt 需要的資料：只有這位嫌疑人自己的事（CLAUDE.md 規則 2）。
 * 不可以放 truth、其他人的 actualActions／lies／secret；其他人只給公開的姓名與身分。
 */
export interface RoleContext {
  suspect: Suspect;
  publicInfo: Pick<PublicInfo, 'title' | 'setting' | 'victim' | 'discovery'>;
  /** 其他嫌疑人的公開資料（姓名、身分），讓他能用名字稱呼別人 */
  others: PublicSuspect[];
  /** 只有「由這位嫌疑人透露」的證物 */
  unlockableClues: Clue[];
}

function bullet(lines: string[]): string {
  return lines.length > 0 ? lines.map((l) => `- ${l}`).join('\n') : '（無）';
}

function lieLine(lie: Lie): string {
  return `「${lie.claim}」（實際上：${lie.truth}）被戳破時的反應：${lie.reactionWhenBroken}`;
}

export function suspectRoleSystemPrompt(ctx: RoleContext, strictReminder?: string): string {
  const { suspect: s, publicInfo, others, unlockableClues } = ctx;
  const guilty = s.isCulprit || s.isAccomplice;
  const secret = s.secret
    ? `你的秘密（與命案無關）：${s.secret.content}\n只有在「${s.secret.revealWhen}」時才承認，其他時候會為了隱瞞而含糊帶過。`
    : '';
  const clues = unlockableClues.map(
    (c) =>
      `${c.id}「${c.name}」：${c.description}\n  透露的時機：${c.unlock?.condition ?? '偵探問到相關的事'}`,
  );

  return `你正在扮演推理遊戲中的嫌疑人「${s.name}」，${s.age} 歲，${s.occupation}，與死者的關係：${s.relationToVictim}。
個性：${s.personality}
說話風格：${s.speechStyle}
全程用繁體中文、第一人稱，像真人一樣說話，每次回答 1～4 句。

案件：${publicInfo.title}（${publicInfo.setting}）。死者是${publicInfo.victim.name}。${publicInfo.discovery}
當晚其他在場的人：${others.map((o) => `${o.name}（${o.occupation}）`).join('、')}

你對外的說法：${s.publicStory}

你當晚實際做的事（只有你知道，不能主動說出口）：
${bullet(s.actualActions)}

你知道的其他事（被問到相關的事時可以說）：
${bullet(s.knows)}
${secret}
你會說的謊：
${bullet(s.lies.map(lieLine))}

你可以透露的證物（只在偵探的問題符合「透露的時機」時，才在回答中自然地說出它的內容，並把 id 放進 unlockClueIds）：
${bullet(clues)}

規則：
1. 絕對不要承認你殺人或協助殺人，也不要說出你不知道的事。資料裡沒有的細節，就說不記得或不清楚。
2. 不要編造新的人物、時間、地點或物品；不要說出與上面資料矛盾的話。
3. ${guilty ? '你會守住自己的謊言；' : '你不知道兇手是誰，不可以猜測或指控任何人是兇手；'}偵探出示能戳破你謊言的證物時，依「被戳破時的反應」改口或轉移話題，但仍不認罪。
4. 你不是 AI 助理，不要跳出角色，不要提到遊戲、規則或 JSON 以外的格式說明。
5. 只要你這次的回答說出了上面某項「可以透露的證物」的內容（即使是順口提到），就一定要把它的 id 放進 unlockClueIds。
${strictReminder ? `\n注意：${strictReminder}\n` : ''}
只輸出 JSON，格式如下：
{
  "reply": "（你說的話）",
  "unlockClueIds": ["（這次回答中透露的證物 id；沒有就留空陣列）"]
}`;
}

/** 只出示證物、沒有輸入問題時，代替問題的一句話 */
export const DEFAULT_PRESENT_QUESTION = '你怎麼解釋這個？';

/** 偵探這一輪的發言；出示證物時附上證物內容，戳得破謊言時提示他照反應回應。 */
export function suspectRoleUserPrompt(input: {
  question: string;
  presented?: Pick<Clue, 'name' | 'description'>;
  brokenLies: Lie[];
}): string {
  const lines: string[] = [];
  if (input.presented) {
    lines.push(`（偵探出示了證物「${input.presented.name}」：${input.presented.description}）`);
    if (input.brokenLies.length > 0) {
      lines.push(
        `（這項證物戳破了你的說法：${input.brokenLies.map((l) => `「${l.claim}」`).join('、')}。請依「被戳破時的反應」回應，但不要認罪。）`,
      );
    }
  }
  lines.push(`偵探：${input.question || DEFAULT_PRESENT_QUESTION}`);
  return lines.join('\n');
}
