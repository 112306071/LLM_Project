import { DIFFICULTY_CONFIG, requiredSecretHolders } from '../difficulty';
import type { PuzzleSpec } from '../puzzleTypes';
import type { Difficulty } from '../types';
import { puzzleBrief } from './puzzle';

/** 範例只放「該填什麼」的說明，避免模型照抄具體內容。 */
const OUTLINE_EXAMPLE = `{
  "theme": "（案件主題）",
  "publicInfo": {
    "title": "（案件標題）",
    "setting": "（地點與年代）",
    "victim": { "name": "（死者姓名）", "age": 60, "description": "（身分與為人）" },
    "discovery": "（何時、何處、被誰發現）",
    "causeOfDeath": "（公開的死因，可以不完整）",
    "briefing": "（150～300 字的案情簡報）"
  },
  "truth": {
    "culpritId": "<兇手的 id>",
    "accompliceId": null,
    "motive": "（兇手的真正動機）",
    "method": "（具體手法，含時間與凶器去向）",
    "timeline": [
      { "time": "HH:MM", "event": "（誰在哪裡做了什麼）", "actorIds": ["<嫌疑人 id>"] }
    ],
    "keyContradictions": [
      { "id": "k1", "description": "（某人說了什麼，但某證物顯示什麼）", "suspectId": "<說謊者 id>", "clueIds": ["c1"] }
    ]
  },
  "suspects": [
    { "id": "<小寫英文 slug>", "name": "（姓名）", "age": 40, "occupation": "（職業）", "relationToVictim": "（與死者的關係）", "pitch": "（一句話角色定位）", "hasSecret": false }
  ],
  "keyClues": [
    { "id": "c1", "name": "（證物名稱）", "gist": "（證物客觀顯示的事實）", "initiallyAvailable": false, "unlockFromId": "<透露者 id，初始公開則填 null>", "unlockCondition": "（偵探問到什麼話題時他會說出來；初始公開則填 null）" }
  ],
  "redHerringTargetId": "<誤導線索指向的無辜者 id>"
}`;

export function outlineSystemPrompt(
  difficulty: Difficulty,
  spec: PuzzleSpec,
  feedback: string[] = [],
): string {
  const config = DIFFICULTY_CONFIG[difficulty];
  const secretCount = requiredSecretHolders(config);
  const params = {
    suspectCount: config.suspectCount,
    keyContradictions: config.keyContradictions,
    redHerrings: config.redHerrings,
    secretHolders: secretCount,
    hasAccomplice: spec.hasAccomplice,
    stars: spec.stars,
  };

  const feedbackBlock =
    feedback.length > 0
      ? `\n上一版被退回，原因如下，這次必須修正：\n${feedback.map((f) => `- ${f}`).join('\n')}\n`
      : '';

  const accompliceRule = spec.hasAccomplice
    ? `另 1 人是共犯（accompliceId），和兇手一起行動或替他掩護；共犯也要有能被證物戳破的謊言。`
    : `沒有共犯，accompliceId 填 null。`;
  const liars = spec.hasAccomplice ? '兇手或共犯（兩人都要至少 1 個）' : '兇手';

  return `你是推理小說作家，要設計一宗可供玩家推理的命案。全部使用繁體中文，人名與地名都是虛構的。
難度參數：${JSON.stringify(params)}
${feedbackBlock}
這一宗的推理設計（最重要，整個案件要圍繞它）：
${puzzleBrief(difficulty, spec)}

規則：
- 嫌疑人共 ${config.suspectCount} 人，其中 1 人是兇手。${accompliceRule}
- 謊言本身要合情合理、在物理上說得通，被證物打臉時才有說服力；不可以前後自相矛盾。
- 必須設計剛好 ${config.keyContradictions} 個關鍵矛盾（keyContradictions），要把證物和證詞對照才看得出來。每個矛盾都必須是「某位嫌疑人的說法」對上「某項證物」，而且要符合上面的推理類型。說謊的人只能是${liars}；無辜者的小謊由秘密處理，不可以當成關鍵矛盾。
- keyClues 列出關鍵矛盾需要的證物（id 用 c1、c2…），gist 寫證物客觀顯示的事實。${config.freeKeyClues > 0 ? `至少 ${config.freeKeyClues} 個關鍵矛盾用到的證物 initiallyAvailable=true（玩家一開始就有）。` : ''}要審問才拿得到的證物（initiallyAvailable=false）用 unlockFromId 指定由哪位「無辜」嫌疑人在審問中透露（他必須合理地知道這件事），unlockCondition 寫偵探問到什麼話題時他會說出來（要自然、玩家猜得到）。
- 推理鏈要能接起來：玩家只靠證物與嫌疑人的證詞，就必須能把每個矛盾連到說謊的人。如果證物本身沒有指名（例如只有鞋印尺寸），就要讓另一項證物或某位無辜者的證詞提供連結（例如有人知道誰穿幾號鞋）。
- 簡報（briefing）150～300 字，只寫公開資訊，不得暗示誰是兇手，也不可以透露本案的推理類型或有沒有共犯（不要寫「找出共犯」「兩人聯手」這類字眼）；兇手的動機或可疑舉動不可直接寫在簡報裡，也不可提到需要審問才能取得的證物。最好讓多位嫌疑人看起來都有嫌疑。簡報要照 suspects 的 name 寫出每位嫌疑人的全名（不要改用英文名或只寫姓），發現屍體的時間要和 publicInfo.discovery 寫的時間一模一樣。
- publicInfo.discovery 的時間與發現者，必須和 timeline 裡「發現屍體」那一筆完全一致；死亡時間如果要寫，寫成推估區間（例：推估死亡時間 20:40～20:45）。
- timeline 至少 8 筆，依時間排序，時間用 HH:MM。每位嫌疑人都要出現，具體寫出他們在案發前後的實際行動。必須包含兇手實際行兇的那一筆（actorIds 含兇手），並交代凶器（或毒物、裝置）原本在哪裡、兇手何時取得、之後去了哪裡。actorIds 只放嫌疑人 id（死者不用放）。
- 先想清楚完整的案發經過再寫：證物顯示的時間、痕跡都必須在對應事件發生之後才可能出現，所有人的說法與目擊都要和 timeline 吻合。無辜者彼此的行蹤要能互相印證，不能讓兩個無辜者的說法互相打架。
- 人名要符合時代與地點的真實感，不要用國籍或職業當名字。嫌疑人 id 用小寫英文 slug（例：butler、maid）。pitch 是一句話的角色定位。
- 證物 gist 只寫客觀事實（例：鞋印長 27 公分、帶紅土；林志強的懷錶，錶殼縫裡有黃銅屑）。物品的主人可以寫明，但不可直接寫出它證明誰說謊或誰是兇手。
- 用 hasSecret=true 標出 ${secretCount} 位有秘密的無辜者：秘密與命案無關，但他會為了隱瞞而說小謊、造成誤會。每位無辜者都要和死者或案件有切身的關係，不要有人置身事外。
- redHerringTargetId 指定一位有秘密的無辜者，之後的誤導線索會指向他，並且都能用他的秘密解釋。
只輸出 JSON，格式如下（範例只列部分項目，實際數量依規則）：
${OUTLINE_EXAMPLE}`;
}

export function outlineUserPrompt(theme: string): string {
  return `案件主題：${theme}。請依規則設計這宗命案，只輸出 JSON。`;
}
