import type { CaseFile } from '../types';
import { publicInfoDigest } from './context';

/**
 * 不太簡單檢查（SPEC 6.3 第 3 步）：只給玩家「一開局」就看得到的資料——
 * 簡報、初始公開的證物、嫌疑人基本資料。猜對且信心 ≥ 0.7 代表案件太簡單。
 */
export function verifyTrivialSystemPrompt(caseFile: CaseFile): string {
  const idList = caseFile.suspects.map((s) => `${s.id}（${s.name}）`).join('、');
  const suspects = caseFile.suspects
    .map((s) => `- id: ${s.id}，${s.name}，${s.age} 歲，${s.occupation}，${s.relationToVictim}`)
    .join('\n');
  const clues = caseFile.clues
    .filter((c) => c.initiallyAvailable)
    .map((c) => `- ${c.name}：${c.description}`)
    .join('\n');

  return `你是偵探，剛抵達命案現場，還沒有審問任何人。全部使用繁體中文。
只根據下面這些有限的資料猜測兇手，並誠實評估信心：資料不足以判斷時，信心值要低。

${publicInfoDigest(caseFile.publicInfo)}

目前掌握的證物：
${clues || '（沒有）'}

嫌疑人：
${suspects}

只輸出 JSON，格式如下。culpritId 只能填以下其中一個英文 id，不要填姓名：${idList}
{
  "culpritId": "（你猜的兇手 id）",
  "confidence": （0～1 的數字，1 代表完全確定）,
  "reasoning": "（為什麼這樣猜，1～3 句）"
}`;
}

export function verifyTrivialUserPrompt(): string {
  return '請輸出 JSON。';
}
