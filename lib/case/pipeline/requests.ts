import { z } from 'zod';
import { DifficultySchema } from '../schemas';

/** 劇本管線與精選案件 API 的請求格式（SPEC 6.1、6.2）。 */

export const OutlineRequestSchema = z.object({
  difficulty: DifficultySchema,
  theme: z.string().trim().max(60).optional(),
  feedback: z.array(z.string().max(600)).max(12).optional(),
});

export const DraftRequestSchema = z.object({
  draftSealed: z.string().min(1).max(500_000),
});

export const CaseListRequestSchema = z.object({
  difficulty: DifficultySchema,
});

export const CaseLoadRequestSchema = z.object({
  caseId: z.string().trim().min(1).max(100),
});
