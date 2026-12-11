import type { CaseFile } from '../types';
import { publicInfoDigest } from './context';

/**
 * 有解檢查（SPEC 6.3 第 2 步）：給模型「玩家理論上能拿到的全部資訊」——
 * 簡報、所有證物（含需審問才能取得的）、每位嫌疑人對外的說法與目擊。
 * 不給任何真相欄位（actualActions、truth、lies.truth、isRedHerring…）。
 */
export function verifySolveSystemPrompt(caseFile: CaseFile): string {
  const hasAccomplice = Boolean(caseFile.truth.accompliceId);
  const idList = caseFile.suspects.map((s) => `${s.id}（${s.name}）`).join('、');
  const testimony = caseFile.suspects
    .map((s) => {
      const claims = s.lies.map((l) => l.claim).filter((c) => !s.publicStory.includes(c));
      return [
        `【${s.name}】id: ${s.id}，${s.age} 歲，${s.occupation}，${s.relationToVictim}`,
        `  說法：${s.publicStory}`,
        ...claims.map((c) => `  另外聲稱：${c}`),
        ...s.knows.map((k) => `  目擊／所知：${k}`),
      ].join('\n');
    })
    .join('\n');
  const clues = caseFile.clues.map((c) => `- ${c.name}：${c.description}`).join('\n');

  return `你是經驗豐富的偵探，正在偵辦一宗命案。全部使用繁體中文。
下面是所有調查資料：案情、全部證物，以及每位嫌疑人的證詞。證詞中可能有人說謊，也可能有證物是誤導。
請把證詞和證物逐一對照，找出互相矛盾的地方，推理出兇手${hasAccomplice ? '與替兇手作假證的共犯' : ''}，並說明動機與手法。

${publicInfoDigest(caseFile.publicInfo)}

證物：
${clues}

嫌疑人證詞：
${testimony}

只輸出 JSON，格式如下。culpritId${hasAccomplice ? '、accompliceId' : ''} 只能填以下其中一個英文 id，不要填姓名：${idList}
{
  "culpritId": "（兇手的 id）",
  "accompliceId": ${hasAccomplice ? '"（共犯的 id）"' : 'null'},
  "motive": "（動機）",
  "method": "（手法）",
  "reasoning": "（推理過程：哪段證詞和哪項證物矛盾，3～6 句）"
}`;
}

export function verifySolveUserPrompt(): string {
  return '請推理並輸出 JSON。';
}
