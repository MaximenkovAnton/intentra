import { z } from 'zod';
import { CatalogSlugSchema, CursorSchema, IdSchema, IsoDateSchema, LimitSchema } from './common.js';
import { StageKindSchema } from './job.js';

export const StackIdSchema = z.enum([
  'typescript',
  'react',
  'node',
  'rust',
  'java',
  'kotlin',
  'infra',
  'tests',
  'docs',
  'other',
]);
export type StackId = z.infer<typeof StackIdSchema>;

export const AgentStageSchema = StageKindSchema;
export type AgentStage = z.infer<typeof AgentStageSchema>;

const SkillSlugListSchema = z
  .array(CatalogSlugSchema)
  .max(20)
  .refine((slugs) => new Set(slugs).size === slugs.length, 'skill slugs must be unique');

export const AgentSchema = z.object({
  id: IdSchema,
  slug: CatalogSlugSchema,
  title: z.string().min(1).max(120),
  role: z.string().min(1).max(120),
  description: z.string().max(500),
  goal: z.string().min(1).max(8000),
  stages: z.array(AgentStageSchema),
  stacks: z.array(StackIdSchema),
  skillSlugs: SkillSlugListSchema,
  enabled: z.boolean(),
  builtin: z.boolean(),
  fallback: z.boolean(),
  runs: z.number().int().min(0),
  sortOrder: z.number().int(),
  createdAt: IsoDateSchema,
  updatedAt: IsoDateSchema,
});
export type Agent = z.infer<typeof AgentSchema>;

export const CreateAgentInputSchema = z
  .object({
    slug: CatalogSlugSchema,
    title: z.string().min(1).max(120),
    role: z.string().min(1).max(120),
    description: z.string().max(500).default(''),
    goal: z.string().min(1).max(8000),
    stages: z.array(AgentStageSchema).default([]),
    stacks: z.array(StackIdSchema).default([]),
    skillSlugs: SkillSlugListSchema.default([]),
    enabled: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
  })
  .strict();
export type CreateAgentInput = z.infer<typeof CreateAgentInputSchema>;

export const UpdateAgentInputSchema = z
  .object({
    title: z.string().min(1).max(120).optional(),
    role: z.string().min(1).max(120).optional(),
    description: z.string().max(500).optional(),
    goal: z.string().min(1).max(8000).optional(),
    stages: z.array(AgentStageSchema).optional(),
    stacks: z.array(StackIdSchema).optional(),
    skillSlugs: SkillSlugListSchema.optional(),
    enabled: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateAgentInput = z.infer<typeof UpdateAgentInputSchema>;

export const SkillSourceUrlSchema = z
  .string()
  .url()
  .max(1000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        url.hostname !== '' &&
        url.username === '' &&
        url.password === '' &&
        url.port === ''
      );
    } catch {
      return false;
    }
  }, 'source URL must use https on the default port without credentials');
export type SkillSourceUrl = z.infer<typeof SkillSourceUrlSchema>;

export const SkillSchema = z.object({
  id: IdSchema,
  slug: CatalogSlugSchema,
  title: z.string().min(1).max(200),
  description: z.string().max(200),
  body: z.string().max(8192),
  builtin: z.boolean(),
  sourceUrl: SkillSourceUrlSchema.nullable(),
  sourceUpdatedAt: IsoDateSchema.nullable(),
  createdAt: IsoDateSchema,
  updatedAt: IsoDateSchema,
});
export type Skill = z.infer<typeof SkillSchema>;

export const CreateSkillInputSchema = z
  .object({
    slug: CatalogSlugSchema,
    title: z.string().min(1).max(200),
    description: z.string().max(200).default(''),
    body: z.string().max(8192),
    sourceUrl: SkillSourceUrlSchema.nullable().optional(),
  })
  .strict();
export type CreateSkillInput = z.infer<typeof CreateSkillInputSchema>;

export const UpdateSkillInputSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(200).optional(),
    body: z.string().max(8192).optional(),
    sourceUrl: SkillSourceUrlSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');
export type UpdateSkillInput = z.infer<typeof UpdateSkillInputSchema>;

export const AgentListSchema = z.object({
  items: z.array(AgentSchema),
  nextCursor: z.string().nullable(),
});
export type AgentList = z.infer<typeof AgentListSchema>;

export const SkillListSchema = z.object({
  items: z.array(SkillSchema),
  nextCursor: z.string().nullable(),
});
export type SkillList = z.infer<typeof SkillListSchema>;

export const CatalogListQuerySchema = z.object({ cursor: CursorSchema, limit: LimitSchema });
export type CatalogListQuery = z.infer<typeof CatalogListQuerySchema>;
