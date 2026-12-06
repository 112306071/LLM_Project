import { describe, expect, it } from 'vitest';
import { PublicCaseSchema } from '@/lib/case/schemas';
import { toPublicCase } from '@/lib/case/toPublicCase';
import type { CaseFile } from '@/lib/case/types';
import { easyCase } from './fixtures/easyCase';

const FORBIDDEN_KEYS = [
  'truth',
  'lies',
  'secret',
  'actualActions',
  'knows',
  'publicStory',
  'culpritId',
  'accompliceId',
  'isCulprit',
  'isAccomplice',
  'isRedHerring',
  'pointsToSuspectId',
  'unlock',
  'imagePrompts',
  'meta',
];

function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectKeys(item, keys));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

describe('toPublicCase', () => {
  const publicCase = toPublicCase(easyCase);
  const json = JSON.stringify(publicCase);

  it('任何深度都不含真相相關欄位', () => {
    const keys = collectKeys(publicCase);
    for (const forbidden of FORBIDDEN_KEYS) {
      expect(keys.has(forbidden), `不應出現欄位 ${forbidden}`).toBe(false);
    }
  });

  it('序列化後不含真相、謊言、秘密、實際行動的文字內容', () => {
    const sensitiveTexts = [
      easyCase.truth.motive,
      easyCase.truth.method,
      ...easyCase.truth.timeline.map((t) => t.event),
      ...easyCase.truth.keyContradictions.map((k) => k.description),
      ...easyCase.suspects.flatMap((s) => [
        ...s.actualActions,
        ...s.knows,
        ...s.lies.flatMap((l) => [l.claim, l.truth, l.reactionWhenBroken]),
        ...(s.secret ? [s.secret.content, s.secret.revealWhen] : []),
      ]),
    ];
    for (const text of sensitiveTexts) {
      expect(json).not.toContain(text);
    }
  });

  it('只包含初始公開的證物，且不含未解鎖證物的內容', () => {
    const initial = easyCase.clues.filter((c) => c.initiallyAvailable);
    const locked = easyCase.clues.filter((c) => !c.initiallyAvailable);
    expect(publicCase.initialClues.map((c) => c.id)).toEqual(initial.map((c) => c.id));
    for (const clue of locked) {
      expect(json).not.toContain(clue.name);
      expect(json).not.toContain(clue.description);
    }
  });

  it('保留公開資訊與嫌疑人基本資料，且符合 PublicCaseSchema', () => {
    expect(publicCase.publicInfo).toEqual(easyCase.publicInfo);
    expect(publicCase.suspects).toHaveLength(easyCase.suspects.length);
    expect(publicCase.suspects[0]).toEqual({
      id: 'butler',
      name: '周德明',
      age: 54,
      occupation: '管家',
      relationToVictim: easyCase.suspects[0].relationToVictim,
    });
    expect(PublicCaseSchema.safeParse(publicCase).success).toBe(true);
  });

  it('輸入物件帶有多餘欄位時也不會被帶出去', () => {
    const withExtras = structuredClone(easyCase) as CaseFile & Record<string, unknown>;
    (withExtras.publicInfo as unknown as Record<string, unknown>).hiddenNote = '兇手是管家';
    (withExtras.suspects[0] as unknown as Record<string, unknown>).extra = '兇手是管家';
    expect(JSON.stringify(toPublicCase(withExtras))).not.toContain('兇手是管家');
  });
});
