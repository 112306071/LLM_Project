import { nanoid } from 'nanoid';
import { llmJson } from '@/lib/ai/llm';
import { outlineSystemPrompt, outlineUserPrompt } from '../prompts/outline';
import { pickPuzzleSpec, type PuzzleSpec } from '../puzzleTypes';
import { pickTheme } from '../themes';
import type { Difficulty } from '../types';
import { outlineSchemaFor, pickSecretHolders, type CaseDraft } from './draft';

export interface OutlineInput {
  difficulty: Difficulty;
  theme?: string;
  feedback?: string[];
  /** 第幾次嘗試（1 起算） */
  attempt?: number;
  /** 指定推理規格（CLI 用）；省略時由程式隨機抽（SPEC 6.9） */
  spec?: PuzzleSpec;
}

/** 管線第 1 步：大綱與真相。 */
export async function runOutline(input: OutlineInput): Promise<CaseDraft> {
  const theme = input.theme?.trim() || pickTheme();
  const spec = input.spec ?? pickPuzzleSpec(input.difficulty);

  const { data: outline } = await llmJson(
    'big',
    [
      { role: 'system', content: outlineSystemPrompt(input.difficulty, spec, input.feedback) },
      { role: 'user', content: outlineUserPrompt(theme) },
    ],
    outlineSchemaFor(input.difficulty, spec),
    { temperature: 0.9, maxTokens: 6000, reasoningEffort: 'medium', label: 'outline' },
  );

  if (!outline.truth.accompliceId) delete outline.truth.accompliceId;

  return {
    id: nanoid(12),
    difficulty: input.difficulty,
    createdAt: new Date().toISOString(),
    attempts: input.attempt ?? 1,
    spec,
    outline,
    secretHolderIds: pickSecretHolders(outline, input.difficulty),
    suspects: [],
  };
}
