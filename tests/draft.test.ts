import { describe, expect, it } from 'vitest';
import { buildClues, linkRedHerrings } from '@/lib/case/pipeline/clues';
import {
  assembleCaseFile,
  cluesSchemaFor,
  nextPendingSuspectId,
  outlineSchemaFor,
  pickSecretHolders,
  suspectDetailSchemaFor,
  type CaseDraft,
  type CluesOutput,
  type Outline,
  type SuspectDetail,
} from '@/lib/case/pipeline/draft';
import { checkStructure } from '@/lib/case/pipeline/structural';
import { mergeSuspect } from '@/lib/case/pipeline/suspects';
import { outlineSystemPrompt } from '@/lib/case/prompts/outline';
import { cluesSystemPrompt } from '@/lib/case/prompts/clues';
import { suspectSystemPrompt } from '@/lib/case/prompts/suspects';
import { CaseFileSchema } from '@/lib/case/schemas';
import { easyCase } from './fixtures/easyCase';

/** 由手寫範例案件反推「模型應該輸出的大綱」。 */
function easyOutline(): Outline {
  return structuredClone({
    theme: easyCase.theme,
    publicInfo: easyCase.publicInfo,
    truth: { ...easyCase.truth, accompliceId: null },
    suspects: easyCase.suspects.map((s) => ({
      id: s.id,
      name: s.name,
      age: s.age,
      occupation: s.occupation,
      relationToVictim: s.relationToVictim,
      pitch: s.personality,
      hasSecret: Boolean(s.secret),
    })),
    keyClues: [
      {
        id: 'c1',
        name: '配電箱紀錄',
        gist: '廚房 20:50 跳電、21:20 才復電',
        initiallyAvailable: false,
        unlockFromId: 'maid',
        unlockCondition: easyCase.clues[0].unlock!.condition,
      },
    ],
    redHerringTargetId: 'nephew',
  });
}

function easyDraft(): CaseDraft {
  const outline = easyOutline();
  delete outline.truth.accompliceId;
  return {
    id: 'draft-1',
    difficulty: 'easy',
    createdAt: '2026-12-05T00:00:00.000Z',
    attempts: 1,
    outline,
    secretHolderIds: pickSecretHolders(outline, 'easy'),
    suspects: [],
  };
}

function detailOf(id: string): SuspectDetail {
  const s = easyCase.suspects.find((x) => x.id === id)!;
  return structuredClone({
    personality: s.personality,
    speechStyle: s.speechStyle,
    publicStory: s.publicStory,
    actualActions: s.actualActions,
    knows: s.knows,
    secret: s.secret ?? null,
    lies: s.lies,
  });
}

function easyCluesOutput(): CluesOutput {
  const byId = (id: string) => easyCase.clues.find((c) => c.id === id)!;
  return {
    keyClues: [
      {
        id: 'c1',
        description: byId('c1').description,
      },
    ],
    redHerrings: [
      {
        name: byId('c3').name,
        description: byId('c3').description,
        initiallyAvailable: true,
        unlockFromId: null,
        unlockCondition: null,
      },
    ],
    otherClues: [
      {
        name: byId('c2').name,
        description: byId('c2').description,
        initiallyAvailable: true,
        unlockFromId: null,
        unlockCondition: null,
      },
      {
        name: byId('c4').name,
        description: byId('c4').description,
        initiallyAvailable: false,
        unlockFromId: 'wife',
        unlockCondition: byId('c4').unlock!.condition,
      },
    ],
    imagePrompts: structuredClone(easyCase.imagePrompts),
  };
}

describe('outlineSchemaFor', () => {
  const schema = outlineSchemaFor('easy');
  const messages = (o: unknown) => {
    const r = schema.safeParse(o);
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it('接受由範例案件反推的大綱', () => {
    expect(messages(easyOutline())).toEqual([]);
  });

  it('嫌疑人數不符', () => {
    const o = easyOutline();
    o.suspects.pop();
    expect(messages(o).join()).toContain('嫌疑人必須剛好 4 位');
  });

  it('矛盾引用的證物不在 keyClues', () => {
    const o = easyOutline();
    o.truth.keyContradictions[0].clueIds = ['c9'];
    expect(messages(o).join()).toContain('clueIds 必須非空，且都要列在 keyClues 中');
  });

  it('關鍵證物全部初始公開', () => {
    const o = easyOutline();
    o.keyClues[0].initiallyAvailable = true;
    expect(messages(o).join()).toContain('至少要有 1 個關鍵證物 initiallyAvailable=false');
  });

  it('未公開的關鍵證物缺少解鎖條件', () => {
    const o = easyOutline();
    o.keyClues[0].unlockCondition = null;
    expect(messages(o).join()).toContain('必須寫 unlockCondition');
  });

  it('證物由兇手透露', () => {
    const o = easyOutline();
    o.keyClues[0].unlockFromId = 'butler';
    expect(messages(o).join()).toContain('證物不能由兇手或共犯透露');
  });

  it('easy 不可有共犯', () => {
    const o = easyOutline();
    o.truth.accompliceId = 'maid';
    expect(messages(o).join()).toContain('此難度沒有共犯');
  });

  it('誤導目標指到兇手時，由程式改選有秘密的無辜者', () => {
    const o = easyOutline();
    o.redHerringTargetId = 'butler';
    for (const s of o.suspects) s.hasSecret = s.id === 'nephew';
    const r = schema.safeParse(o);
    expect(r.success && r.data.redHerringTargetId).toBe('nephew');
  });

  it('誤導目標不存在時，改選無辜者', () => {
    const o = easyOutline();
    o.redHerringTargetId = 'ghost';
    for (const s of o.suspects) s.hasSecret = false;
    const r = schema.safeParse(o);
    expect(r.success && r.data.redHerringTargetId).not.toBe('ghost');
    expect(r.success && r.data.redHerringTargetId).not.toBe('butler');
  });

  it('關鍵矛盾的說謊者不可以是無辜者', () => {
    const o = easyOutline();
    o.truth.keyContradictions[0].suspectId = 'maid';
    expect(messages(o).join()).toContain('說謊者只能是兇手或共犯');
  });

  it('actorIds 放了死者時由程式刪掉', () => {
    const o = easyOutline();
    o.truth.timeline[0].actorIds = ['victim', ...o.truth.timeline[0].actorIds];
    const r = schema.safeParse(o);
    expect(r.success && r.data.truth.timeline[0].actorIds).not.toContain('victim');
  });

  it('id 必須是英文 slug', () => {
    const o = easyOutline();
    o.suspects[0].id = '管家';
    expect(messages(o).join()).toContain('slug');
  });

  it('簡報提到需要審問才能取得的證物', () => {
    const o = easyOutline();
    o.publicInfo.briefing += '現場還找到一本配電箱紀錄。';
    expect(messages(o).join()).toContain('簡報不可提到需要審問才能取得的證物「配電箱紀錄」');
  });

  it('hard 必須有共犯', () => {
    const r = outlineSchemaFor('hard').safeParse(easyOutline());
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message).join()).toContain('必須設定共犯');
  });
});

describe('pickSecretHolders', () => {
  it('優先採用模型標記的人', () => {
    expect(pickSecretHolders(easyOutline(), 'easy')).toEqual(['nephew']);
  });

  it('誤導目標一定有秘密；標記不足時補齊、過多時截斷，且不選兇手', () => {
    const o = easyOutline();
    o.suspects.forEach((s) => (s.hasSecret = false));
    expect(pickSecretHolders(o, 'easy')).toEqual(['nephew']);
    expect(pickSecretHolders(o, 'normal')).toEqual(['nephew', 'maid']);
    o.suspects.forEach((s) => (s.hasSecret = true));
    expect(pickSecretHolders(o, 'easy')).toEqual(['nephew']);
    o.suspects.find((s) => s.id === 'nephew')!.hasSecret = false;
    o.suspects.find((s) => s.id === 'wife')!.hasSecret = true;
    expect(pickSecretHolders(o, 'normal')).toEqual(['nephew', 'maid']);
  });
});

describe('suspectDetailSchemaFor', () => {
  const draft = easyDraft();
  const issues = (id: string, detail: unknown) => {
    const r = suspectDetailSchemaFor(draft, id).safeParse(detail);
    return r.success ? '' : r.error.issues.map((i) => i.message).join();
  };

  it('接受範例中的每位嫌疑人', () => {
    for (const s of easyCase.suspects) expect(issues(s.id, detailOf(s.id))).toBe('');
  });

  it('兇手的謊言沒有證物可戳破', () => {
    const d = detailOf('butler');
    d.lies[0].breaksOnClueIds = [];
    expect(issues('butler', d)).toContain('不可為空');
  });

  it('引用不存在的證物', () => {
    const d = detailOf('butler');
    d.lies[0].breaksOnClueIds = ['c1', 'c8'];
    expect(issues('butler', d)).toContain('不認得：c8');
  });

  it('兇手缺少對應關鍵矛盾的謊言', () => {
    const d = detailOf('butler');
    d.lies = [];
    const errors = issues('butler', d);
    expect(errors).toContain('兇手至少要有 1 條謊言');
    expect(errors).toContain('關鍵矛盾 k1');
  });

  it('被指定有秘密的人沒有寫秘密', () => {
    const d = detailOf('nephew');
    d.secret = null;
    expect(issues('nephew', d)).toContain('secret 不可為 null');
  });
});

describe('mergeSuspect', () => {
  it('身分旗標由程式決定，未被指定的無辜者秘密會被移除', () => {
    const draft = easyDraft();
    const maidDetail = {
      ...detailOf('maid'),
      secret: { content: '多出來的秘密', revealWhen: 'x' },
    };
    const maid = mergeSuspect(draft, 'maid', maidDetail);
    expect(maid.secret).toBeUndefined();
    expect(maid.isCulprit).toBe(false);

    const butler = mergeSuspect(draft, 'butler', detailOf('butler'));
    expect(butler).toMatchObject({
      id: 'butler',
      name: '周德明',
      isCulprit: true,
      isAccomplice: false,
    });
  });
});

describe('cluesSchemaFor', () => {
  it('誤導證物數量不符、缺頭像描述', () => {
    const draft = easyDraft();
    const output = easyCluesOutput();
    output.redHerrings.push({ ...output.redHerrings[0] });
    delete output.imagePrompts.portraits.wife;
    const r = cluesSchemaFor(draft).safeParse(output);
    const errors = r.success ? '' : r.error.issues.map((i) => i.message).join();
    expect(errors).toContain('redHerrings 必須剛好 1 個');
    expect(errors).toContain('portraits 缺少：wife');
  });
});

describe('完整組裝流程', () => {
  it('outline → suspects → clues → CaseFile 通過 Zod 與結構檢查', () => {
    let draft = easyDraft();
    expect(nextPendingSuspectId(draft)).toBe('butler');
    for (const s of easyCase.suspects) {
      draft = {
        ...draft,
        suspects: [...draft.suspects, mergeSuspect(draft, s.id, detailOf(s.id))],
      };
    }
    expect(nextPendingSuspectId(draft)).toBeUndefined();

    const output = easyCluesOutput();
    expect(cluesSchemaFor(draft).safeParse(output).success).toBe(true);
    draft = { ...draft, clues: buildClues(draft, output), imagePrompts: output.imagePrompts };

    const caseFile = assembleCaseFile(draft, { big: 'big', small: 'small' });
    expect(CaseFileSchema.safeParse(caseFile).success).toBe(true);
    expect(checkStructure(caseFile)).toEqual({ passed: true, errors: [] });
    expect(caseFile.truth).not.toHaveProperty('accompliceId');
    expect(caseFile.clues.map((c) => [c.id, c.isRedHerring, c.pointsToSuspectId])).toEqual([
      ['c1', false, undefined],
      ['c2', true, 'nephew'],
      ['c3', false, undefined],
      ['c4', false, undefined],
    ]);
    expect(caseFile.clues[2].initiallyAvailable).toBe(true);
    expect(caseFile.clues[3].unlock?.suspectId).toBe('wife');
  });

  it('由兇手透露的補充證物會被捨棄，不算錯', () => {
    let draft = easyDraft();
    for (const s of easyCase.suspects) {
      draft = {
        ...draft,
        suspects: [...draft.suspects, mergeSuspect(draft, s.id, detailOf(s.id))],
      };
    }
    const output = easyCluesOutput();
    output.otherClues[1].unlockFromId = 'butler';
    expect(cluesSchemaFor(draft).safeParse(output).success).toBe(true);
    const clues = buildClues(draft, output);
    expect(clues.map((c) => c.name)).not.toContain('私人帳本');
    expect(clues).toHaveLength(3);
  });

  it('誤導或補充證物與關鍵證物同名時退回', () => {
    const output = easyCluesOutput();
    output.redHerrings[0].name = '配電箱紀錄';
    const r = cluesSchemaFor(easyDraft()).safeParse(output);
    expect(r.error?.issues.map((i) => i.message).join()).toContain('「配電箱紀錄」與其他證物重複');
  });

  it('補充證物至少要有 1 個初始公開', () => {
    const output = easyCluesOutput();
    output.otherClues = output.otherClues.filter((c) => !c.initiallyAvailable);
    const r = cluesSchemaFor(easyDraft()).safeParse(output);
    expect(r.error?.issues.map((i) => i.message).join()).toContain(
      '至少要有 1 個 initiallyAvailable',
    );
  });

  it('模型多寫的關鍵證物會被忽略，缺少時才算錯', () => {
    const output = easyCluesOutput();
    output.keyClues.push({ id: 'c9', description: '多寫的' });
    expect(cluesSchemaFor(easyDraft()).safeParse(output).success).toBe(true);
    output.keyClues = output.keyClues.filter((c) => c.id !== 'c1');
    const r = cluesSchemaFor(easyDraft()).safeParse(output);
    expect(r.error?.issues.map((i) => i.message).join()).toContain('keyClues 缺少：c1');
  });

  it('草稿未完成時不能組裝', () => {
    expect(() => assembleCaseFile(easyDraft(), { big: 'b', small: 's' })).toThrow('尚未完成');
  });
});

describe('prompts', () => {
  it('outline prompt 帶入難度參數與 feedback', () => {
    const prompt = outlineSystemPrompt('hard', ['兇手太明顯']);
    expect(prompt).toContain('剛好 3 個關鍵矛盾');
    expect(prompt).toContain('共犯');
    expect(prompt).toContain('兇手太明顯');
  });

  it('無辜者的 prompt 要求他不知道兇手、並帶入他能透露的證物', () => {
    const prompt = suspectSystemPrompt(easyDraft(), 'maid');
    expect(prompt).toContain('他是無辜者');
    expect(prompt).toContain('配電箱紀錄');
  });

  it('clues prompt 帶入誤導目標與數量', () => {
    let draft = easyDraft();
    for (const s of easyCase.suspects) {
      draft = {
        ...draft,
        suspects: [...draft.suspects, mergeSuspect(draft, s.id, detailOf(s.id))],
      };
    }
    const prompt = cluesSystemPrompt(draft);
    expect(prompt).toContain('剛好 1 個誤導證物');
    expect(prompt).toContain('林志遠（nephew）');
  });
});

describe('SuspectDetailSchema 的 secret 容錯', () => {
  it('description 視為 content，空物件視為沒有秘密', () => {
    const draft = easyDraft();
    const schema = suspectDetailSchemaFor(draft, 'maid');
    const base = detailOf('maid');
    const withDescription = schema.parse({
      ...base,
      secret: { description: '偷偷交了男朋友', revealWhen: '被問到' },
    });
    expect(withDescription.secret?.content).toBe('偷偷交了男朋友');
    expect(schema.parse({ ...base, secret: {} }).secret).toBeNull();
  });
});

describe('outline 的 timeline 規則', () => {
  it('每位嫌疑人都要出現在 timeline', () => {
    const o = easyOutline();
    o.truth.timeline = o.truth.timeline.map((t) => ({
      ...t,
      actorIds: t.actorIds.filter((id) => id !== 'wife'),
    }));
    const r = outlineSchemaFor('easy').safeParse(o);
    expect(r.error?.issues.map((i) => i.message).join()).toContain('缺少：wife');
  });
});

describe('linkRedHerrings', () => {
  it('把誤導證物接到誤導目標那些無法被戳破的謊言上，其他人不變', () => {
    let draft = easyDraft();
    for (const s of easyCase.suspects) {
      draft = {
        ...draft,
        suspects: [...draft.suspects, mergeSuspect(draft, s.id, detailOf(s.id))],
      };
    }
    const clues = buildClues(draft, easyCluesOutput());
    const linked = linkRedHerrings(draft, clues);
    const nephew = linked.find((s) => s.id === 'nephew')!;
    expect(nephew.lies[0].breaksOnClueIds).toEqual(['c2']);
    const butler = linked.find((s) => s.id === 'butler')!;
    expect(butler.lies[0].breaksOnClueIds).toEqual(['c1']);

    const caseFile = assembleCaseFile(
      { ...draft, suspects: linked, clues, imagePrompts: easyCase.imagePrompts },
      { big: 'b', small: 's' },
    );
    expect(checkStructure(caseFile).passed).toBe(true);
  });
});
