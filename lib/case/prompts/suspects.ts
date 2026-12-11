import { roleOf, type CaseDraft } from '../pipeline/draft';
import { outlineDigest, suspectsDigest } from './context';
import { puzzleSuspectRule } from './puzzle';

/** 範例只放「該填什麼」的說明，避免模型照抄具體內容。 */
function suspectExample(hasSecret: boolean): string {
  const secret = hasSecret
    ? `{ "content": "（秘密的內容）", "revealWhen": "（偵探做到什麼時他才承認）" }`
    : 'null';
  return `{
  "personality": "（符合這個角色、與其他嫌疑人明顯不同的個性）",
  "speechStyle": "（說話方式與口頭習慣，以及被逼問時的反應）",
  "publicStory": "（第一人稱的對外說法，含不在場證明）",
  "actualActions": ["HH:MM （他實際做的事）", "HH:MM （…）"],
  "knows": ["（他看到或聽到、關於別人的事實）"],
  "secret": ${secret},
  "lies": [
    {
      "claim": "（他會說的謊）",
      "truth": "（實際情況）",
      "breaksOnClueIds": ["（能戳破這個謊的證物 id）"],
      "reactionWhenBroken": "（被戳破時的反應：改口或轉移話題，但不認罪）"
    }
  ],
  "suspicions": [
    { "targetId": "<他懷疑的嫌疑人 id>", "reason": "（他為什麼懷疑對方：他真的看到或聽到的事）" }
  ]
}`;
}

export function suspectSystemPrompt(draft: CaseDraft, suspectId: string): string {
  const { outline } = draft;
  const suspect = outline.suspects.find((s) => s.id === suspectId);
  if (!suspect) throw new Error(`找不到嫌疑人 ${suspectId}`);
  const role = roleOf(outline, suspectId);
  const hasSecret = draft.secretHolderIds.includes(suspectId);
  const myContradictions = outline.truth.keyContradictions.filter((k) => k.suspectId === suspectId);
  const myUnlocks = outline.keyClues.filter((c) => c.unlockFromId === suspectId);

  const rules: string[] = [
    role === 'culprit'
      ? '- 他是兇手。'
      : role === 'accomplice'
        ? '- 他是共犯，替兇手作假的不在場證明。'
        : '- 他是無辜者，不知道兇手是誰，knows 裡不可以出現「某人是兇手」之類的判斷。',
    '- actualActions 必須與時間線一致，每條以 HH:MM 開頭。',
    '- publicStory 是他用第一人稱對外的說法（含不在場證明）；若他有謊言，publicStory 要包含謊言的內容。除了 lies 列出的謊言之外，publicStory 必須是實話，而且前後不能自相矛盾（例如前面說進過主屋、後面又說沒進過屋內）。',
    '- 謊言要合情合理、在物理上說得通，被戳破時才有說服力。',
    '- knows 只寫他實際可能看到或聽到、關於別人的事實，要與時間線一致；目擊的時間與內容必須和其他嫌疑人的實際行動吻合。',
    '- 所有內容都以這個角色本人的視角來寫，提到其他人時用對方的名字，不要和其他嫌疑人的經歷混在一起。',
    '- 只能提到大綱裡的嫌疑人與死者，不要創造其他有名字的人物。',
    '- breaksOnClueIds 只能使用關鍵證物的 id。',
  ];
  if (myContradictions.length > 0) {
    rules.push(
      `- lies 必須包含對應以下關鍵矛盾的謊言，breaksOnClueIds 要包含該矛盾的證物：${myContradictions
        .map((k) => `${k.id}（證物 ${k.clueIds.join(',')}）：${k.description}`)
        .join('；')}`,
    );
  }
  if (role !== 'innocent') {
    rules.push(
      '- 每條謊言都要能被證物戳破（breaksOnClueIds 不可為空）；reactionWhenBroken 是改口或轉移話題，但不認罪。',
    );
  }
  if (hasSecret) {
    rules.push(
      '- 他有一個秘密（secret）：與命案無關，但他會為了隱瞞而說小謊，造成誤會。revealWhen 寫偵探做到什麼時他才會承認。這個小謊也要寫進 lies（breaksOnClueIds 可以是空陣列）。',
    );
  } else {
    rules.push('- 他沒有秘密，secret 填 null。');
  }
  if (suspectId === outline.redHerringTargetId) {
    rules.push(
      '- 之後會有幾項誤導證物讓他看起來可疑；他的秘密與相關的小謊，要能在偵探拿這些證物質問時合理解釋（說出秘密後嫌疑就洗清）。',
    );
  }
  if (myUnlocks.length > 0) {
    rules.push(
      `- 他知道以下證物相關的事，knows 必須包含這些事實，審問時才能透露：${myUnlocks
        .map((c) => `${c.id}「${c.name}」：${c.gist}`)
        .join('；')}`,
    );
  }
  if (role === 'innocent' && myContradictions.length === 0 && !hasSecret) {
    rules.push('- 他沒有需要隱瞞的事，lies 填空陣列。');
  }
  rules.push(
    role === 'innocent'
      ? '- suspicions：0～2 個他懷疑的人（targetId 用嫌疑人 id）與根據；根據必須是他真的看到、聽到的事（可以是誤會），沒有就填空陣列。'
      : `- suspicions：0～2 個他「懷疑」的無辜者與根據（可以是故意誤導），不可以是自己${role === 'culprit' && outline.truth.accompliceId ? '或共犯' : role === 'accomplice' ? '或兇手' : ''}；沒有就填空陣列。`,
  );
  if (draft.spec) {
    const rule = puzzleSuspectRule(draft.spec, role, suspectId === outline.redHerringTargetId);
    if (rule) rules.push(rule);
  }

  const others =
    draft.suspects.length > 0
      ? `\n已完成的其他嫌疑人（他的說法與目擊必須和這些內容吻合，不能互相打架）：\n${suspectsDigest(draft)}\n`
      : '';

  return `你是推理小說作家，正在完成一宗命案中某位嫌疑人的詳細設定。全部使用繁體中文。
以下是案件大綱與真相：
${outlineDigest(outline)}
${others}
請完成嫌疑人「${suspect.name}」（id: ${suspect.id}）的完整設定。
${rules.join('\n')}
只輸出 JSON，格式如下：
${suspectExample(hasSecret)}`;
}

export function suspectUserPrompt(draft: CaseDraft, suspectId: string): string {
  const suspect = draft.outline.suspects.find((s) => s.id === suspectId);
  return `請輸出「${suspect?.name ?? suspectId}」的設定 JSON。`;
}
