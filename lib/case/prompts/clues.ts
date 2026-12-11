import { DIFFICULTY_CONFIG } from '../difficulty';
import type { CaseDraft } from '../pipeline/draft';
import { outlineDigest, suspectsDigest } from './context';
import { puzzleClueRule } from './puzzle';

/** 範例只放「該填什麼」的說明，避免模型照抄具體內容。 */
const CLUES_EXAMPLE = `{
  "keyClues": [
    {
      "id": "c1",
      "description": "（證物的客觀描述：玩家看到的內容，具體到時間、數字或物件）"
    }
  ],
  "redHerrings": [
    {
      "name": "（證物名稱）",
      "description": "（看似指向誤導目標的客觀描述）",
      "initiallyAvailable": true,
      "unlockFromId": null,
      "unlockCondition": null
    }
  ],
  "otherClues": [
    {
      "name": "（證物名稱）",
      "description": "（補充證物的客觀描述）",
      "initiallyAvailable": false,
      "unlockFromId": "<透露者 id>",
      "unlockCondition": "（偵探問到什麼話題時會說出來）"
    }
  ],
  "imagePrompts": {
    "scene": "(English: location, era, time of night, lighting, key objects; no people, no text)",
    "portraits": { "<suspectId>": "(English: age, gender, hairstyle, era-appropriate clothing)" }
  }
}`;

export function cluesSystemPrompt(draft: CaseDraft): string {
  const config = DIFFICULTY_CONFIG[draft.difficulty];
  const target = draft.outline.suspects.find((s) => s.id === draft.outline.redHerringTargetId);
  const sameTarget = config.redHerringsSameTarget ? '全部' : '';
  const nameOf = (id: string | null) =>
    draft.outline.suspects.find((s) => s.id === id)?.name ?? id ?? '';
  const keyClueLines = draft.outline.keyClues
    .map((c) =>
      c.initiallyAvailable
        ? `  - ${c.id}「${c.name}」：初始公開`
        : `  - ${c.id}「${c.name}」：需要審問 ${nameOf(c.unlockFromId)}（${c.unlockFromId}）才能取得`,
    )
    .join('\n');

  const puzzleRule = draft.spec ? puzzleClueRule(draft.spec) : null;
  const extraRule = puzzleRule ? `${puzzleRule}\n` : '';

  return `你是推理小說作家，正在為一宗命案設計證物。證物名稱與描述全部使用繁體中文（只有 imagePrompts 用英文）。
案件大綱與真相：
${outlineDigest(draft.outline)}

嫌疑人設定：
${suspectsDigest(draft)}

規則：
- keyClues 只放以下關鍵證物，每個一筆，id 不可更改：
${keyClueLines}
  description 要客觀描述玩家看到的內容，具體到時間、數字或物件，但不要直接寫出結論，也不可直接寫出證物屬於誰（例如不可寫「與某人的鞋完全吻合」「這證明某人說謊」），玩家要自己對照證詞。證物上的時間必須和時間線吻合。description 只寫證物本身的內容，不要寫取得方式、出處或給玩家的說明。
- redHerrings：剛好 ${config.redHerrings} 個誤導證物，${sameTarget}看起來指向 ${target ? `${target.name}（${target.id}）` : '某位無辜者'}，而且每一個都要能用他的秘密合理解釋（偵探拿它質問他時，他會因此說出秘密、洗清嫌疑）。不可以和真相矛盾。最好 initiallyAvailable=true。
- redHerrings 與 otherClues 都必須是全新的證物，不可以和關鍵證物或彼此重複（同一件物品不要寫兩次）。
- otherClues：1～2 個補充證物，格式與 redHerrings 相同；其中至少 1 個是 initiallyAvailable=true 的案發現場描述，讓玩家一開始就有線索可以對照。另一個可以是透露動機、需要審問才能取得的線索。
- 未初始公開的證物要設定 unlockFromId（必須是無辜嫌疑人的 id，兇手與共犯不會主動透露證物）與 unlockCondition（偵探問到什麼話題時會說出來）。
${extraRule}- imagePrompts.scene：案發現場的英文描述，包含地點、年代、時間、光線、關鍵物件，不要有人物與文字。
- imagePrompts.portraits：每位嫌疑人（${draft.outline.suspects.map((s) => s.id).join('、')}）的英文外貌描述（年齡、性別、服裝要符合年代）。
只輸出 JSON，格式如下：
${CLUES_EXAMPLE}`;
}

export function cluesUserPrompt(): string {
  return '請依規則輸出證物 JSON。';
}
