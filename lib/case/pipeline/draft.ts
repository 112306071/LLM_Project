import { z } from 'zod';
import { DIFFICULTY_CONFIG, requiredSecretHolders } from '../difficulty';
import { defaultPuzzleSpec, starRequirements, type PuzzleSpec } from '../puzzleTypes';
import {
  ClueSchema,
  DifficultySchema,
  KeyContradictionSchema,
  PublicInfoSchema,
  PuzzleTypeSchema,
  SuspectSchema,
  TimelineEventSchema,
} from '../schemas';
import type { CaseFile, Difficulty } from '../types';
import { checkBriefing, checkTimeline } from './structural';

const text = z.string().trim().min(1);
const slug = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]*$/, 'id 必須是小寫英文 slug，例如 butler');

// ---------------------------------------------------------------------------
// outline 步驟
// ---------------------------------------------------------------------------

export const OutlineSuspectSchema = z.object({
  id: slug,
  name: text,
  age: z.number().int().positive(),
  occupation: text,
  relationToVictim: text,
  /** 一句話角色定位 */
  pitch: text,
  /** 模型建議此人有秘密；實際人選由程式依難度決定 */
  hasSecret: z.boolean(),
});

export const KeyClueSketchSchema = z.object({
  id: z.string().regex(/^c\d+$/, '證物 id 格式為 c1、c2…'),
  name: text,
  /** 這項證物顯示了什麼（一兩句） */
  gist: text,
  initiallyAvailable: z.boolean(),
  /** 未初始公開時，由哪位嫌疑人透露 */
  unlockFromId: slug.nullable(),
  /** 未初始公開時，偵探問到什麼話題時會透露 */
  unlockCondition: text.nullable().optional(),
});

const OutlineBaseSchema = z.object({
  theme: text,
  publicInfo: PublicInfoSchema,
  truth: z.object({
    culpritId: slug,
    accompliceId: slug.nullable().optional(),
    motive: text,
    method: text,
    timeline: z.array(TimelineEventSchema).min(8, 'timeline 至少要 8 筆'),
    keyContradictions: z.array(KeyContradictionSchema),
  }),
  suspects: z.array(OutlineSuspectSchema),
  keyClues: z.array(KeyClueSketchSchema).min(1),
  /** 誤導線索要指向的無辜者 */
  redHerringTargetId: slug,
});

export type Outline = z.infer<typeof OutlineBaseSchema>;
export type OutlineSuspect = z.infer<typeof OutlineSuspectSchema>;
export type KeyClueSketch = z.infer<typeof KeyClueSketchSchema>;

/** 模型常把死者（victim）也放進 actorIds；SPEC 規定只放嫌疑人，直接刪掉即可，不必重叫模型。 */
function dropNonSuspectActors(o: Outline): Outline {
  const ids = new Set(o.suspects.map((s) => s.id));
  const timeline = o.truth.timeline.map((e) => ({
    ...e,
    actorIds: e.actorIds.filter((id) => ids.has(id)),
  }));
  return { ...o, truth: { ...o.truth, timeline } };
}

/**
 * 模型常把誤導目標指到兇手或共犯身上；誤導目標本來就可由程式決定（SPEC 6.2「outline 產出」），
 * 所以不合格時直接改選一位無辜者（優先選標了 hasSecret 的人），不為此重叫模型。
 */
export function normalizeOutline(o: Outline): Outline {
  o = dropNonSuspectActors(o);
  const guilty = new Set([o.truth.culpritId, o.truth.accompliceId ?? null]);
  const innocents = o.suspects.filter((s) => !guilty.has(s.id));
  if (innocents.some((s) => s.id === o.redHerringTargetId)) return o;
  const pick = innocents.find((s) => s.hasSecret) ?? innocents[0];
  return pick ? { ...o, redHerringTargetId: pick.id } : o;
}

/**
 * 依難度與推理規格產生 outline 的 schema，數量與引用錯誤在這一層就擋下（觸發 chatJson 重試）。
 * spec 省略時用難度的預設規格（舊草稿、測試）。
 */
export function outlineSchemaFor(
  difficulty: Difficulty,
  spec: PuzzleSpec = defaultPuzzleSpec(difficulty),
) {
  const config = DIFFICULTY_CONFIG[difficulty];
  const stars = starRequirements(difficulty, spec.stars, spec.hasAccomplice);
  return OutlineBaseSchema.transform(normalizeOutline).superRefine((o, ctx) => {
    const issue = (message: string, path: (string | number)[] = []) =>
      ctx.addIssue({ code: 'custom', message, path });

    if (o.suspects.length !== config.suspectCount) {
      issue(`嫌疑人必須剛好 ${config.suspectCount} 位`, ['suspects']);
    }
    if (o.truth.keyContradictions.length !== config.keyContradictions) {
      issue(`keyContradictions 必須剛好 ${config.keyContradictions} 個`, [
        'truth',
        'keyContradictions',
      ]);
    }

    const ids = o.suspects.map((s) => s.id);
    if (new Set(ids).size !== ids.length) issue('嫌疑人 id 不可重複', ['suspects']);
    const exists = (id: string) => ids.includes(id);
    const clueIds = o.keyClues.map((c) => c.id);
    if (new Set(clueIds).size !== clueIds.length) issue('keyClues 的 id 不可重複', ['keyClues']);

    if (!exists(o.truth.culpritId)) issue('culpritId 必須是嫌疑人的 id', ['truth', 'culpritId']);
    const accompliceId = o.truth.accompliceId ?? null;
    if (spec.hasAccomplice) {
      if (!accompliceId || !exists(accompliceId) || accompliceId === o.truth.culpritId) {
        issue('必須設定共犯 accompliceId，且是兇手以外的嫌疑人', ['truth', 'accompliceId']);
      }
    } else if (accompliceId) {
      issue('這個案件沒有共犯，accompliceId 必須是 null', ['truth', 'accompliceId']);
    }
    const isInnocent = (id: string) => id !== o.truth.culpritId && id !== accompliceId;

    if (!exists(o.redHerringTargetId) || !isInnocent(o.redHerringTargetId)) {
      issue('redHerringTargetId 必須是無辜嫌疑人的 id', ['redHerringTargetId']);
    }

    o.truth.timeline.forEach((event, i) => {
      for (const actorId of event.actorIds) {
        if (!exists(actorId)) {
          issue(`actorIds 只能放嫌疑人 id（死者不用放）：「${actorId}」不存在`, [
            'truth',
            'timeline',
            i,
          ]);
        }
      }
    });
    for (const error of checkTimeline(o.truth.timeline)) issue(error, ['truth', 'timeline']);
    const names = o.suspects.map((s) => s.name);
    for (const error of checkBriefing(o.publicInfo, names))
      issue(error, ['publicInfo', 'briefing']);
    const appearing = new Set(o.truth.timeline.flatMap((t) => t.actorIds));
    const absent = ids.filter((id) => !appearing.has(id));
    if (absent.length > 0) {
      issue(`timeline 要寫出每位嫌疑人的行動，缺少：${absent.join('、')}`, ['truth', 'timeline']);
    }

    o.truth.keyContradictions.forEach((k, i) => {
      if (!exists(k.suspectId)) issue('suspectId 不存在', ['truth', 'keyContradictions', i]);
      if (k.clueIds.length === 0 || !k.clueIds.every((id) => clueIds.includes(id))) {
        issue('clueIds 必須非空，且都要列在 keyClues 中', ['truth', 'keyContradictions', i]);
      }
    });
    if (!o.truth.keyContradictions.some((k) => k.suspectId === o.truth.culpritId)) {
      issue('至少要有 1 個關鍵矛盾是兇手的謊言', ['truth', 'keyContradictions']);
    }
    o.truth.keyContradictions.forEach((k, i) => {
      if (exists(k.suspectId) && isInnocent(k.suspectId)) {
        issue('關鍵矛盾的說謊者只能是兇手或共犯，不可以是無辜者', [
          'truth',
          'keyContradictions',
          i,
        ]);
      }
    });
    if (config.contradictionsSpread && spec.hasAccomplice) {
      const liars = new Set(o.truth.keyContradictions.map((k) => k.suspectId));
      if (liars.size < 2) {
        issue('關鍵矛盾要分散在至少 2 位不同嫌疑人', ['truth', 'keyContradictions']);
      }
    }

    if (o.keyClues.every((c) => c.initiallyAvailable)) {
      issue('至少要有 1 個關鍵證物 initiallyAvailable=false，需審問才能取得', ['keyClues']);
    }
    const hidden = o.keyClues.filter((c) => !c.initiallyAvailable).length;
    if (hidden < stars.hiddenKeyClues) {
      issue(
        `這個星等至少要有 ${stars.hiddenKeyClues} 個關鍵證物 initiallyAvailable=false（現在 ${hidden} 個）`,
        ['keyClues'],
      );
    }
    const usedClueIds = new Set(o.truth.keyContradictions.flatMap((k) => k.clueIds));
    const free = o.keyClues.filter((c) => c.initiallyAvailable && usedClueIds.has(c.id)).length;
    if (free < config.freeKeyClues) {
      issue(
        `此難度至少要有 ${config.freeKeyClues} 個關鍵矛盾用到的證物 initiallyAvailable=true（現在 ${free} 個）`,
        ['keyClues'],
      );
    }
    const combined = o.truth.keyContradictions.filter((k) => k.clueIds.length >= 2).length;
    if (combined < stars.combinedContradictions) {
      issue(
        `這個星等至少要有 ${stars.combinedContradictions} 個關鍵矛盾的 clueIds 有 2 項以上證物（現在 ${combined} 個）`,
        ['truth', 'keyContradictions'],
      );
    }
    if (spec.puzzleType === 'message' && !o.keyClues.some((c) => c.initiallyAvailable)) {
      issue('死者的留言要是 initiallyAvailable=true 的關鍵證物', ['keyClues']);
    }
    for (const c of o.keyClues) {
      if (!c.initiallyAvailable && o.publicInfo.briefing.includes(c.name)) {
        issue(`簡報不可提到需要審問才能取得的證物「${c.name}」`, ['publicInfo', 'briefing']);
      }
    }
    o.keyClues.forEach((c, i) => {
      if (c.initiallyAvailable) return;
      if (!c.unlockFromId || !exists(c.unlockFromId)) {
        issue('未初始公開的證物必須設定 unlockFromId（嫌疑人 id）', ['keyClues', i]);
      } else if (!isInnocent(c.unlockFromId)) {
        issue('證物不能由兇手或共犯透露，請改由無辜者透露', ['keyClues', i]);
      }
      if (!c.unlockCondition) {
        issue('未初始公開的證物必須寫 unlockCondition（偵探問到什麼話題時會透露）', [
          'keyClues',
          i,
        ]);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// suspects 步驟（每位嫌疑人一次）
// ---------------------------------------------------------------------------

/** 容忍模型常見的變形：用 description 代替 content、空物件代表沒有秘密。 */
function normalizeSecret(value: unknown): unknown {
  if (value === undefined || value === '') return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length === 0) return null;
  if (record.content === undefined && typeof record.description === 'string') {
    return { ...record, content: record.description };
  }
  return value;
}

export const SuspectDetailSchema = z.object({
  personality: text,
  speechStyle: text,
  publicStory: text,
  actualActions: z.array(text).min(1),
  knows: z.array(text),
  secret: z.preprocess(normalizeSecret, z.object({ content: text, revealWhen: text }).nullable()),
  lies: z.array(
    z.object({
      claim: text,
      truth: text,
      breaksOnClueIds: z.array(z.string()),
      reactionWhenBroken: text,
    }),
  ),
  /** 他懷疑誰、根據什麼（SPEC 6.9）；模型常省略，空陣列等同沒有 */
  suspicions: z
    .array(z.object({ targetId: z.string().trim().min(1), reason: text }))
    .max(2)
    .optional(),
});
export type SuspectDetail = z.infer<typeof SuspectDetailSchema>;

export type SuspectRole = 'culprit' | 'accomplice' | 'innocent';

/** 依此嫌疑人的身分產生 schema。 */
export function suspectDetailSchemaFor(draft: CaseDraft, suspectId: string) {
  const { outline } = draft;
  const role = roleOf(outline, suspectId);
  const keyClueIds = outline.keyClues.map((c) => c.id);
  const mustHaveSecret = draft.secretHolderIds.includes(suspectId);
  const myContradictions = outline.truth.keyContradictions.filter((k) => k.suspectId === suspectId);
  const suspectIds = outline.suspects.map((s) => s.id);
  const puzzleType = draft.spec?.puzzleType;

  return SuspectDetailSchema.superRefine((d, ctx) => {
    const issue = (message: string, path: (string | number)[] = []) =>
      ctx.addIssue({ code: 'custom', message, path });

    (d.suspicions ?? []).forEach((suspicion, i) => {
      if (!suspectIds.includes(suspicion.targetId)) {
        issue(`suspicions 的 targetId 只能是嫌疑人 id：${suspectIds.join('、')}`, [
          'suspicions',
          i,
        ]);
      } else if (suspicion.targetId === suspectId) {
        issue('不能懷疑自己', ['suspicions', i]);
      } else if (role !== 'innocent' && roleOf(outline, suspicion.targetId) !== 'innocent') {
        issue('兇手與共犯不會懷疑彼此', ['suspicions', i]);
      }
    });
    if (puzzleType === 'blame' && (d.suspicions ?? []).length === 0) {
      issue('互相指控的案件，每位嫌疑人都要有 1 個 suspicions', ['suspicions']);
    }

    d.lies.forEach((lie, i) => {
      const unknown = lie.breaksOnClueIds.filter((id) => !keyClueIds.includes(id));
      if (unknown.length > 0) {
        issue(`breaksOnClueIds 只能使用 ${keyClueIds.join('、')}，不認得：${unknown.join('、')}`, [
          'lies',
          i,
        ]);
      }
      if (role !== 'innocent' && lie.breaksOnClueIds.length === 0) {
        issue('兇手／共犯的每條謊言都必須能被證物戳破（breaksOnClueIds 不可為空）', ['lies', i]);
      }
    });
    if (role === 'culprit' && d.lies.length === 0) issue('兇手至少要有 1 條謊言', ['lies']);
    for (const k of myContradictions) {
      const covered = d.lies.some((lie) =>
        lie.breaksOnClueIds.some((id) => k.clueIds.includes(id)),
      );
      if (!covered) {
        issue(`必須有一條謊言對應關鍵矛盾 ${k.id}，breaksOnClueIds 包含 ${k.clueIds.join('、')}`, [
          'lies',
        ]);
      }
    }
    if (mustHaveSecret && !d.secret) issue('此人被指定有秘密，secret 不可為 null', ['secret']);
  });
}

// ---------------------------------------------------------------------------
// clues 步驟
// ---------------------------------------------------------------------------

const ExtraClueSchema = z.object({
  name: text,
  description: text,
  initiallyAvailable: z.boolean(),
  unlockFromId: slug.nullable(),
  unlockCondition: text.nullable(),
});

export const CluesOutputBaseSchema = z.object({
  keyClues: z.array(z.object({ id: z.string(), description: text })),
  redHerrings: z.array(ExtraClueSchema),
  otherClues: z.array(ExtraClueSchema),
  imagePrompts: z.object({
    scene: text,
    portraits: z.record(z.string(), text),
  }),
});
export type CluesOutput = z.infer<typeof CluesOutputBaseSchema>;

export function cluesSchemaFor(draft: CaseDraft) {
  const { outline } = draft;
  const config = DIFFICULTY_CONFIG[draft.difficulty];
  const suspectIds = outline.suspects.map((s) => s.id);

  return CluesOutputBaseSchema.superRefine((o, ctx) => {
    const issue = (message: string, path: (string | number)[] = []) =>
      ctx.addIssue({ code: 'custom', message, path });

    // 模型多寫的關鍵證物會被忽略；只有缺少時才算錯
    const missingKey = outline.keyClues.filter((k) => !o.keyClues.some((c) => c.id === k.id));
    if (missingKey.length > 0) {
      issue(`keyClues 缺少：${missingKey.map((k) => k.id).join('、')}`, ['keyClues']);
    }

    if (o.redHerrings.length !== config.redHerrings) {
      issue(`redHerrings 必須剛好 ${config.redHerrings} 個`, ['redHerrings']);
    }
    if (o.otherClues.length < 1 || o.otherClues.length > 2) {
      issue('otherClues 要 1～2 個', ['otherClues']);
    }
    if (!o.otherClues.some((c) => c.initiallyAvailable)) {
      issue('otherClues 至少要有 1 個 initiallyAvailable=true（例如案發現場的描述）', [
        'otherClues',
      ]);
    }

    const checkExtra = (list: CluesOutput['redHerrings'], key: 'redHerrings' | 'otherClues') =>
      list.forEach((c, i) => {
        if (c.initiallyAvailable) return;
        if (!c.unlockFromId || !suspectIds.includes(c.unlockFromId) || !c.unlockCondition) {
          issue('未初始公開的證物必須設定 unlockFromId（嫌疑人 id）與 unlockCondition', [key, i]);
        } else if (key === 'redHerrings' && roleOf(outline, c.unlockFromId) !== 'innocent') {
          issue('證物不能由兇手或共犯透露，請改由無辜者透露', [key, i]);
        }
        // otherClues 由兇手／共犯透露的，會在 buildClues 直接捨棄，不算錯
      });
    checkExtra(o.redHerrings, 'redHerrings');
    checkExtra(o.otherClues, 'otherClues');

    // 誤導與補充證物不可以是關鍵證物換個說法再寫一次
    const usedNames = new Set(outline.keyClues.map((c) => c.name.trim()));
    for (const [key, list] of [
      ['redHerrings', o.redHerrings],
      ['otherClues', o.otherClues],
    ] as const) {
      list.forEach((c, i) => {
        const name = c.name.trim();
        if (usedNames.has(name)) {
          issue(`「${name}」與其他證物重複，請換成不同的證物`, [key, i]);
        }
        usedNames.add(name);
      });
    }

    const missing = suspectIds.filter((id) => !o.imagePrompts.portraits[id]);
    if (missing.length > 0) {
      issue(`imagePrompts.portraits 缺少：${missing.join('、')}`, ['imagePrompts', 'portraits']);
    }
  });
}

// ---------------------------------------------------------------------------
// 草稿本體
// ---------------------------------------------------------------------------

export const CaseDraftSchema = z.object({
  id: z.string().min(1),
  difficulty: DifficultySchema,
  createdAt: z.string(),
  attempts: z.number().int().nonnegative(),
  /** 程式抽的推理規格（SPEC 6.9）；舊草稿沒有 */
  spec: z
    .object({
      puzzleType: PuzzleTypeSchema,
      stars: z.number().int().min(1).max(10),
      hasAccomplice: z.boolean(),
      motive: z.string().optional(),
    })
    .optional(),
  outline: OutlineBaseSchema,
  secretHolderIds: z.array(z.string()),
  /** 已完成的嫌疑人（依 outline 順序逐一補上） */
  suspects: z.array(SuspectSchema),
  clues: z.array(ClueSchema).optional(),
  imagePrompts: z
    .object({ scene: z.string(), portraits: z.record(z.string(), z.string()) })
    .optional(),
});
export type CaseDraft = z.infer<typeof CaseDraftSchema>;

export function roleOf(outline: Outline, suspectId: string): SuspectRole {
  if (suspectId === outline.truth.culpritId) return 'culprit';
  if (suspectId === outline.truth.accompliceId) return 'accomplice';
  return 'innocent';
}

/**
 * 由程式決定有秘密的無辜者：誤導目標一定有秘密（誤導證物要靠秘密解釋），
 * 其次採用模型標了 hasSecret 的人，人數不足或過多時由程式補齊或截斷。
 */
export function pickSecretHolders(outline: Outline, difficulty: Difficulty): string[] {
  const needed = requiredSecretHolders(DIFFICULTY_CONFIG[difficulty]);
  const innocents = outline.suspects.filter((s) => roleOf(outline, s.id) === 'innocent');
  const priority = (s: OutlineSuspect) =>
    s.id === outline.redHerringTargetId ? 0 : s.hasSecret ? 1 : 2;
  return [...innocents]
    .sort((a, b) => priority(a) - priority(b))
    .slice(0, needed)
    .map((s) => s.id);
}

export function nextPendingSuspectId(draft: CaseDraft): string | undefined {
  const done = new Set(draft.suspects.map((s) => s.id));
  return draft.outline.suspects.find((s) => !done.has(s.id))?.id;
}

/** 草稿三步都完成後組成正式的 CaseFile。 */
export function assembleCaseFile(
  draft: CaseDraft,
  models: { big: string; small: string },
): CaseFile {
  if (nextPendingSuspectId(draft) || !draft.clues || !draft.imagePrompts) {
    throw new Error('草稿尚未完成，無法組成案件');
  }
  const { outline } = draft;
  const order = outline.suspects.map((s) => s.id);
  return {
    id: draft.id,
    difficulty: draft.difficulty,
    ...(draft.spec ? { puzzleType: draft.spec.puzzleType, stars: draft.spec.stars } : {}),
    theme: outline.theme,
    publicInfo: outline.publicInfo,
    truth: {
      culpritId: outline.truth.culpritId,
      ...(outline.truth.accompliceId ? { accompliceId: outline.truth.accompliceId } : {}),
      motive: outline.truth.motive,
      method: outline.truth.method,
      timeline: outline.truth.timeline,
      keyContradictions: outline.truth.keyContradictions,
    },
    suspects: [...draft.suspects].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
    clues: draft.clues,
    imagePrompts: draft.imagePrompts,
    meta: {
      createdAt: draft.createdAt,
      models,
      attempts: draft.attempts,
    },
  };
}
