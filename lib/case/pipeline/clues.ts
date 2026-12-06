import { llmJson } from '@/lib/ai/llm';
import { cluesSystemPrompt, cluesUserPrompt } from '../prompts/clues';
import type { Clue, Suspect } from '../types';
import {
  cluesSchemaFor,
  nextPendingSuspectId,
  roleOf,
  type CaseDraft,
  type CluesOutput,
} from './draft';

/** 把模型輸出組成 Clue[]：關鍵證物沿用大綱的 id 與解鎖設定，其餘證物由程式編號。 */
export function buildClues(draft: CaseDraft, output: CluesOutput): Clue[] {
  const { outline } = draft;
  const keyClues: Clue[] = outline.keyClues.map((sketch) => {
    const written = output.keyClues.find((c) => c.id === sketch.id);
    const clue: Clue = {
      id: sketch.id,
      name: sketch.name,
      description: written?.description ?? sketch.gist,
      initiallyAvailable: sketch.initiallyAvailable,
      isRedHerring: false,
    };
    if (!sketch.initiallyAvailable && sketch.unlockFromId) {
      clue.unlock = {
        suspectId: sketch.unlockFromId,
        condition: sketch.unlockCondition ?? `偵探問到「${sketch.name}」相關的事`,
      };
    }
    return clue;
  });

  let nextNumber = Math.max(0, ...keyClues.map((c) => Number(c.id.slice(1)) || 0)) + 1;
  const extra = (list: CluesOutput['redHerrings'], isRedHerring: boolean): Clue[] =>
    list.map((c) => {
      const clue: Clue = {
        id: `c${nextNumber++}`,
        name: c.name,
        description: c.description,
        initiallyAvailable: c.initiallyAvailable,
        isRedHerring,
      };
      if (!c.initiallyAvailable && c.unlockFromId && c.unlockCondition) {
        clue.unlock = { suspectId: c.unlockFromId, condition: c.unlockCondition };
      }
      if (isRedHerring) clue.pointsToSuspectId = outline.redHerringTargetId;
      return clue;
    });

  // 補充證物是附加內容：兇手或共犯不會主動透露證物，這類直接捨棄
  const otherClues = output.otherClues.filter(
    (c) =>
      c.initiallyAvailable || !c.unlockFromId || roleOf(outline, c.unlockFromId) === 'innocent',
  );
  return [...keyClues, ...extra(output.redHerrings, true), ...extra(otherClues, false)];
}

/**
 * 讓誤導證物形成閉環：把誤導證物接到「誤導目標」那些沒有證物可戳破的謊言上。
 * 偵探拿誤導證物質問他時，就會觸發他的反應、說出秘密，不會變成死胡同。
 */
export function linkRedHerrings(draft: CaseDraft, clues: Clue[]): Suspect[] {
  const redHerringIds = clues
    .filter((c) => c.isRedHerring && c.pointsToSuspectId === draft.outline.redHerringTargetId)
    .map((c) => c.id);
  if (redHerringIds.length === 0) return draft.suspects;
  return draft.suspects.map((s) =>
    s.id !== draft.outline.redHerringTargetId
      ? s
      : {
          ...s,
          lies: s.lies.map((lie) =>
            lie.breaksOnClueIds.length === 0 ? { ...lie, breaksOnClueIds: redHerringIds } : lie,
          ),
        },
  );
}

/** 管線第 3 步：證物與生圖 prompt。 */
export async function runClues(draft: CaseDraft): Promise<CaseDraft> {
  if (nextPendingSuspectId(draft)) throw new Error('嫌疑人尚未全部完成，不能產生證物');
  const { data } = await llmJson(
    'big',
    [
      { role: 'system', content: cluesSystemPrompt(draft) },
      { role: 'user', content: cluesUserPrompt() },
    ],
    cluesSchemaFor(draft),
    { temperature: 0.9, maxTokens: 2200, reasoningEffort: 'low', label: 'clues' },
  );

  const suspectIds = new Set(draft.outline.suspects.map((s) => s.id));
  const portraits = Object.fromEntries(
    Object.entries(data.imagePrompts.portraits).filter(([id]) => suspectIds.has(id)),
  );

  const clues = buildClues(draft, data);
  return {
    ...draft,
    suspects: linkRedHerrings(draft, clues),
    clues,
    imagePrompts: { scene: data.imagePrompts.scene, portraits },
  };
}
