import { roleOf, type CaseDraft, type Outline } from '../pipeline/draft';
import type { PublicInfo } from '../types';

/** 玩家看得到的案情（驗證 prompt 用，不含任何真相）。 */
export function publicInfoDigest(info: PublicInfo): string {
  return [
    `案件：${info.title}（${info.setting}）`,
    `死者：${info.victim.name}，${info.victim.age} 歲，${info.victim.description}`,
    `發現經過：${info.discovery}`,
    `死因：${info.causeOfDeath}`,
    `案情簡報：${info.briefing}`,
  ].join('\n');
}

const ROLE_LABEL = { culprit: '兇手', accomplice: '共犯', innocent: '無辜' } as const;

/** 生成用的精簡案件摘要（純文字，比整份 JSON 省 tokens）。只在後端的生成步驟使用。 */
export function outlineDigest(outline: Outline): string {
  const { publicInfo, truth } = outline;
  const lines = [
    `主題：${outline.theme}；地點年代：${publicInfo.setting}`,
    `死者：${publicInfo.victim.name}（${publicInfo.victim.age} 歲），${publicInfo.victim.description}`,
    `發現經過：${publicInfo.discovery}；死因：${publicInfo.causeOfDeath}`,
    `兇手：${truth.culpritId}${truth.accompliceId ? `；共犯：${truth.accompliceId}` : ''}`,
    `動機：${truth.motive}`,
    `手法：${truth.method}`,
    '時間線：',
    ...truth.timeline.map(
      (t) => `  ${t.time} ${t.event}${t.actorIds.length ? `［${t.actorIds.join(',')}］` : ''}`,
    ),
    '關鍵矛盾：',
    ...truth.keyContradictions.map(
      (k) => `  ${k.id}（說謊者 ${k.suspectId}，證物 ${k.clueIds.join(',')}）：${k.description}`,
    ),
    '關鍵證物：',
    ...outline.keyClues.map(
      (c) =>
        `  ${c.id}「${c.name}」：${c.gist}（${c.initiallyAvailable ? '初始公開' : `由 ${c.unlockFromId} 透露`}）`,
    ),
    '嫌疑人：',
    ...outline.suspects.map(
      (s) =>
        `  ${s.id} ${s.name}（${s.age} 歲，${s.occupation}，${s.relationToVictim}）［${ROLE_LABEL[roleOf(outline, s.id)]}］${s.pitch}`,
    ),
  ];
  return lines.join('\n');
}

/** 已完成的嫌疑人設定摘要，給 clues 步驟使用。 */
export function suspectsDigest(draft: CaseDraft): string {
  return draft.suspects
    .map((s) => {
      const parts = [`${s.id} ${s.name}：對外說法「${s.publicStory}」`];
      if (s.secret) parts.push(`  秘密：${s.secret.content}`);
      for (const lie of s.lies) {
        parts.push(`  謊言「${lie.claim}」（戳破證物：${lie.breaksOnClueIds.join(',') || '無'}）`);
      }
      if (s.knows.length) parts.push(`  知道：${s.knows.join('；')}`);
      for (const suspicion of s.suspicions ?? []) {
        parts.push(`  懷疑 ${suspicion.targetId}：${suspicion.reason}`);
      }
      return parts.join('\n');
    })
    .join('\n');
}
