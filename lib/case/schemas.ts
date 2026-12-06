import { z } from 'zod';
import type {
  CaseFile,
  Clue,
  Difficulty,
  PublicCase,
  PublicInfo,
  Suspect,
  Truth,
  VerificationResult,
} from './types';

const text = z.string().trim().min(1);
const id = z.string().trim().min(1);

export const DifficultySchema = z.enum(['easy', 'normal', 'hard']) satisfies z.ZodType<Difficulty>;

export const PublicInfoSchema = z.object({
  title: text,
  setting: text,
  victim: z.object({
    name: text,
    age: z.number().int().positive(),
    description: text,
  }),
  discovery: text,
  causeOfDeath: text,
  briefing: text,
}) satisfies z.ZodType<PublicInfo>;

export const TimelineEventSchema = z.object({
  time: text,
  event: text,
  actorIds: z.array(id),
});

export const KeyContradictionSchema = z.object({
  id,
  description: text,
  suspectId: id,
  clueIds: z.array(id),
});

export const TruthSchema = z.object({
  culpritId: id,
  accompliceId: id.optional(),
  motive: text,
  method: text,
  timeline: z.array(TimelineEventSchema).min(1),
  keyContradictions: z.array(KeyContradictionSchema),
}) satisfies z.ZodType<Truth>;

export const LieSchema = z.object({
  claim: text,
  truth: text,
  breaksOnClueIds: z.array(id),
  reactionWhenBroken: text,
});

export const SuspectSchema = z.object({
  id,
  name: text,
  age: z.number().int().positive(),
  occupation: text,
  relationToVictim: text,
  personality: text,
  speechStyle: text,
  publicStory: text,
  actualActions: z.array(text),
  knows: z.array(text),
  secret: z.object({ content: text, revealWhen: text }).optional(),
  lies: z.array(LieSchema),
  isCulprit: z.boolean(),
  isAccomplice: z.boolean(),
}) satisfies z.ZodType<Suspect>;

export const ClueSchema = z.object({
  id,
  name: text,
  description: text,
  initiallyAvailable: z.boolean(),
  unlock: z.object({ suspectId: id, condition: text }).optional(),
  isRedHerring: z.boolean(),
  pointsToSuspectId: id.optional(),
}) satisfies z.ZodType<Clue>;

export const VerificationResultSchema = z.object({
  solvable: z.object({ passed: z.boolean(), answer: z.string(), reasoning: z.string() }),
  notTrivial: z.object({
    passed: z.boolean(),
    guessedCulpritId: z.string(),
    confidence: z.number().min(0).max(1),
  }),
  structural: z.object({ passed: z.boolean(), errors: z.array(z.string()) }),
}) satisfies z.ZodType<VerificationResult>;

export const CaseFileSchema = z.object({
  id,
  difficulty: DifficultySchema,
  theme: text,
  publicInfo: PublicInfoSchema,
  truth: TruthSchema,
  suspects: z.array(SuspectSchema).min(1),
  clues: z.array(ClueSchema).min(1),
  imagePrompts: z.object({
    scene: text,
    portraits: z.record(z.string(), z.string()),
  }),
  meta: z.object({
    createdAt: z.string(),
    models: z.object({ big: z.string(), small: z.string() }),
    attempts: z.number().int().nonnegative(),
    verification: VerificationResultSchema.optional(),
  }),
}) satisfies z.ZodType<CaseFile>;

const PublicClueSchema = ClueSchema.pick({ id: true, name: true, description: true });

export const PublicCaseSchema = z.object({
  id,
  difficulty: DifficultySchema,
  publicInfo: PublicInfoSchema,
  suspects: z.array(
    SuspectSchema.pick({
      id: true,
      name: true,
      age: true,
      occupation: true,
      relationToVictim: true,
    }),
  ),
  initialClues: z.array(PublicClueSchema),
}) satisfies z.ZodType<PublicCase>;
