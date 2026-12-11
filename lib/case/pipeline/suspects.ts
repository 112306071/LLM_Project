import { llmJson } from '@/lib/ai/llm';
import { suspectSystemPrompt, suspectUserPrompt } from '../prompts/suspects';
import type { Suspect } from '../types';
import {
  nextPendingSuspectId,
  roleOf,
  suspectDetailSchemaFor,
  type CaseDraft,
  type SuspectDetail,
} from './draft';

/** 把模型產生的細節與大綱的基本資料合併；身分旗標與秘密由程式決定。 */
export function mergeSuspect(draft: CaseDraft, suspectId: string, detail: SuspectDetail): Suspect {
  const base = draft.outline.suspects.find((s) => s.id === suspectId);
  if (!base) throw new Error(`找不到嫌疑人 ${suspectId}`);
  const role = roleOf(draft.outline, suspectId);
  const keepSecret = role !== 'innocent' || draft.secretHolderIds.includes(suspectId);

  return {
    id: base.id,
    name: base.name,
    age: base.age,
    occupation: base.occupation,
    relationToVictim: base.relationToVictim,
    personality: detail.personality,
    speechStyle: detail.speechStyle,
    publicStory: detail.publicStory,
    actualActions: detail.actualActions,
    knows: detail.knows,
    ...(keepSecret && detail.secret ? { secret: detail.secret } : {}),
    lies: detail.lies,
    ...(detail.suspicions && detail.suspicions.length > 0 ? { suspicions: detail.suspicions } : {}),
    isCulprit: role === 'culprit',
    isAccomplice: role === 'accomplice',
  };
}

/** 補齊一位嫌疑人（已完成者會被覆蓋）。 */
export async function runSuspect(draft: CaseDraft, suspectId: string): Promise<CaseDraft> {
  const { data } = await llmJson(
    'big',
    [
      { role: 'system', content: suspectSystemPrompt(draft, suspectId) },
      { role: 'user', content: suspectUserPrompt(draft, suspectId) },
    ],
    suspectDetailSchemaFor(draft, suspectId),
    { temperature: 0.9, maxTokens: 4000, reasoningEffort: 'medium', label: `suspect:${suspectId}` },
  );

  const suspect = mergeSuspect(draft, suspectId, data);
  return {
    ...draft,
    suspects: [...draft.suspects.filter((s) => s.id !== suspectId), suspect],
  };
}

/**
 * 管線第 2 步：逐一補齊尚未完成的嫌疑人（循序執行）。
 * onProgress 在每位完成後呼叫，方便呼叫端保存進度（遇到 RATE_LIMITED 時不會全部重來）。
 */
export async function runSuspects(
  draft: CaseDraft,
  onProgress?: (draft: CaseDraft) => void | Promise<void>,
): Promise<CaseDraft> {
  let current = draft;
  for (let id = nextPendingSuspectId(current); id; id = nextPendingSuspectId(current)) {
    current = await runSuspect(current, id);
    await onProgress?.(current);
  }
  return current;
}
