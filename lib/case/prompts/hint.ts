import type { HintStep } from '../hint';

/** 提示（SPEC 6.5）：模型只拿到程式決定好的「下一步」，看不到真相。 */
export function hintSystemPrompt(): string {
  return `你是推理遊戲裡的資深警探，正在給新手偵探一句提示。全部使用繁體中文。

規則：
1. 只能根據「下一步」改寫成一句自然、有點懸念的提示，30～70 字。
2. 不可以說出誰是兇手、誰在說謊，也不可以說出證物證明了什麼；只能指出該去調查哪裡、該去問誰、該對照哪兩項資訊。
3. 不要加入「下一步」裡沒有的人名、證物或細節。
4. 如果偵探的筆記裡已經寫到相關的事，可以順著他的筆記提醒，但不要替他下結論。

只輸出 JSON，格式如下：
{
  "hint": "（提示）"
}`;
}

const KIND_LABEL: Record<HintStep['kind'], string> = {
  search: '去調查現場的某個地方',
  ask: '去問某位嫌疑人',
  compare: '對照證物與證詞',
  motive: '補上動機或手法的線索',
  accuse: '準備指認',
};

export function hintUserPrompt(step: HintStep, notes: string): string {
  const trimmed = notes.trim().slice(0, 1000);
  return `下一步（${KIND_LABEL[step.kind]}）：${step.text}
偵探的筆記：${trimmed || '（沒有）'}`;
}
