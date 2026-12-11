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
import type { PuzzleSpec } from '@/lib/case/puzzleTypes';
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
    expect(messages(o).join()).toContain('這個案件沒有共犯');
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

describe('outlineSchemaFor 依推理規格檢查', () => {
  const messagesFor = (spec: PuzzleSpec, o: Outline) => {
    const r = outlineSchemaFor('easy', spec).safeParse(o);
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };
  const easy1: PuzzleSpec = { puzzleType: 'alibi', stars: 1, hasAccomplice: false };

  it('1 星：一項證物、一個要審問的證物就夠', () => {
    expect(messagesFor(easy1, easyOutline())).toEqual([]);
  });

  it('2 星：關鍵矛盾要合併 2 項證物', () => {
    const spec = { ...easy1, stars: 2 };
    expect(messagesFor(spec, easyOutline()).join()).toContain('2 項以上證物');
    const o = easyOutline();
    o.keyClues.push({
      id: 'c2',
      name: '廚房的時鐘',
      gist: '停在 20:50',
      initiallyAvailable: true,
      unlockFromId: null,
      unlockCondition: null,
    });
    o.truth.keyContradictions[0].clueIds = ['c1', 'c2'];
    expect(messagesFor(spec, o)).toEqual([]);
  });

  it('3 星：至少 2 項關鍵證物要審問才拿得到', () => {
    const o = easyOutline();
    o.keyClues.push({
      id: 'c2',
      name: '廚房的時鐘',
      gist: '停在 20:50',
      initiallyAvailable: true,
      unlockFromId: null,
      unlockCondition: null,
    });
    o.truth.keyContradictions[0].clueIds = ['c1', 'c2'];
    expect(messagesFor({ ...easy1, stars: 3 }, o).join()).toContain(
      '至少要有 2 個關鍵證物 initiallyAvailable=false',
    );
  });

  it('死者的留言要是初始公開的關鍵證物', () => {
    expect(messagesFor({ ...easy1, puzzleType: 'message' }, easyOutline()).join()).toContain(
      '死者的留言',
    );
  });

  it('困難版沒有共犯的規格：填了 accompliceId 會退回，不要求矛盾分散', () => {
    const spec: PuzzleSpec = { puzzleType: 'route', stars: 7, hasAccomplice: false };
    const r = outlineSchemaFor('hard', spec).safeParse(easyOutline());
    const messages = r.success ? [] : r.error.issues.map((i) => i.message);
    expect(messages.join()).not.toContain('accompliceId');
    expect(messages.join()).not.toContain('分散');
    const o = easyOutline();
    o.truth.accompliceId = 'maid';
    const r2 = outlineSchemaFor('hard', spec).safeParse(o);
    expect(r2.error?.issues.map((i) => i.message).join()).toContain(
      '這個案件沒有共犯，accompliceId 必須是 null',
    );
  });
});

describe('suspicions（懷疑誰）', () => {
  const withSpec = (spec?: PuzzleSpec): CaseDraft => ({
    ...easyDraft(),
    ...(spec ? { spec } : {}),
  });
  const messages = (draft: CaseDraft, id: string, detail: SuspectDetail) => {
    const r = suspectDetailSchemaFor(draft, id).safeParse(detail);
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it('targetId 必須存在、不能是自己', () => {
    const d = detailOf('maid');
    d.suspicions = [{ targetId: 'ghost', reason: '看到他' }];
    expect(messages(withSpec(), 'maid', d).join()).toContain('targetId 只能是嫌疑人 id');
    d.suspicions = [{ targetId: 'maid', reason: '看到他' }];
    expect(messages(withSpec(), 'maid', d).join()).toContain('不能懷疑自己');
    d.suspicions = [{ targetId: 'nephew', reason: '聽到他和死者吵架' }];
    expect(messages(withSpec(), 'maid', d)).toEqual([]);
  });

  it('互相指控的案件，每個人都要有懷疑的對象', () => {
    const spec: PuzzleSpec = { puzzleType: 'blame', stars: 4, hasAccomplice: false };
    expect(messages(withSpec(spec), 'maid', detailOf('maid')).join()).toContain(
      '每位嫌疑人都要有 1 個 suspicions',
    );
  });

  it('mergeSuspect 保留 suspicions，空陣列就省略', () => {
    const d = detailOf('maid');
    d.suspicions = [{ targetId: 'nephew', reason: '聽到他和死者吵架' }];
    expect(mergeSuspect(easyDraft(), 'maid', d).suspicions).toEqual(d.suspicions);
    d.suspicions = [];
    expect(mergeSuspect(easyDraft(), 'maid', d)).not.toHaveProperty('suspicions');
  });

  it('嫌疑人 prompt 帶入推理類型的要求', () => {
    const spec: PuzzleSpec = { puzzleType: 'blame', stars: 5, hasAccomplice: false };
    const prompt = suspectSystemPrompt(withSpec(spec), 'butler');
    expect(prompt).toContain('「互相指控」');
    expect(prompt).toContain('suspicions 必須指控一位無辜者');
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

  it('草稿有推理規格時，組裝出的 CaseFile 帶推理類型與星等', () => {
    let draft: CaseDraft = {
      ...easyDraft(),
      spec: { puzzleType: 'alibi', stars: 2, hasAccomplice: false },
    };
    for (const s of easyCase.suspects) {
      draft = {
        ...draft,
        suspects: [...draft.suspects, mergeSuspect(draft, s.id, detailOf(s.id))],
      };
    }
    const output = easyCluesOutput();
    draft = { ...draft, clues: buildClues(draft, output), imagePrompts: output.imagePrompts };
    const caseFile = assembleCaseFile(draft, { big: 'big', small: 'small' });
    expect(caseFile).toMatchObject({ puzzleType: 'alibi', stars: 2 });
    expect(checkStructure(caseFile).errors).toEqual([]);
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
    const prompt = outlineSystemPrompt(
      'hard',
      { puzzleType: 'division', stars: 9, hasAccomplice: true, motive: '嫉妒' },
      ['兇手太明顯'],
    );
    expect(prompt).toContain('剛好 3 個關鍵矛盾');
    expect(prompt).toContain('共犯（accompliceId）');
    expect(prompt).toContain('兇手太明顯');
    expect(prompt).toContain('「分工」');
    expect(prompt).toContain('目標難度 9 星');
    // 有共犯：證物要求比同星等沒有共犯的少一級（9 星沒共犯要 2 個合併矛盾）
    expect(prompt).toContain('少一級');
    expect(prompt).toContain('至少 1 個關鍵矛盾要把 2 項以上的證物合起來');
    expect(prompt).toContain('動機方向：嫉妒');
    const solo = outlineSystemPrompt('hard', {
      puzzleType: 'blame',
      stars: 9,
      hasAccomplice: false,
    });
    expect(solo).toContain('至少 2 個關鍵矛盾要把 2 項以上的證物合起來');
    expect(solo).not.toContain('少一級');
    expect(solo).toContain('不可以透露本案的推理類型或有沒有共犯');
  });

  it('沒有共犯的困難規格，prompt 要求 accompliceId 填 null', () => {
    const prompt = outlineSystemPrompt('hard', {
      puzzleType: 'route',
      stars: 7,
      hasAccomplice: false,
    });
    expect(prompt).toContain('accompliceId 填 null');
    expect(prompt).toContain('「動線與捷徑」');
    expect(prompt).toContain('每個關鍵矛盾用 1 項證物就能戳破');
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
