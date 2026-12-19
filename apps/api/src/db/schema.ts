import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type {
  AdapterDescriptor,
  Channel,
  NotificationChannel,
  ClaimStatus,
  DecisionStatus,
  Density,
  EscalationOption,
  EscalationStatus,
  FindingClass,
  FindingStatus,
  IntentPriority,
  IntentStatus,
  JobLane,
  JobStatus,
  MemoryCodeRef,
  MemoryProbe,
  NotificationKind,
  ProjectRole,
  QuestionKind,
  RunnerStatus,
  SpecStatus,
  StageKind,
  StageStatus,
  StackId,
  Theme,
  UpdateStatus,
  VerdictDecision,
  WorkflowId,
} from '@intentra/contracts';

const createdAt = () => timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow();
const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    reservedInteractiveShare: integer('reserved_interactive_share').notNull().default(20),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('workspaces_key_uq').on(table.key),
    check('workspaces_reserved_interactive_share_check', sql`${table.reservedInteractiveShare} between 0 and 100`),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idpSubject: text('idp_subject').notNull(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    groups: jsonb('groups').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    locale: text('locale').$type<'ru' | 'en'>().notNull().default('ru'),
    theme: text('theme').$type<Theme>().notNull().default('dark'),
    density: text('density').$type<Density>().notNull().default('comfortable'),
    timezone: text('timezone'),
    activeProjectId: uuid('active_project_id').references((): AnyPgColumn => projects.id, {
      onDelete: 'set null',
    }),
    activeWorkspaceId: uuid('active_workspace_id').references((): AnyPgColumn => workspaces.id, {
      onDelete: 'set null',
    }),
    isAdmin: boolean('is_admin').notNull().default(false),
    status: text('status').notNull().default('active'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('users_idp_subject_uq').on(table.idpSubject),
    uniqueIndex('users_email_uq').on(table.email),
    check('users_theme_check', sql`${table.theme} in ('light', 'dark', 'system')`),
    check('users_density_check', sql`${table.density} in ('comfortable', 'compact')`),
    index('users_active_project_idx').on(table.activeProjectId),
    index('users_active_workspace_idx').on(table.activeWorkspaceId),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<ProjectRole>().notNull(),
    direct: boolean('direct').notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    index('workspace_members_user_idx').on(table.userId),
    index('workspace_members_workspace_created_idx').on(table.workspaceId, table.createdAt),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: at('expires_at').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    authMethod: text('auth_method').$type<'oidc' | 'dev' | 'device'>().notNull(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_uq').on(table.tokenHash),
    index('sessions_expires_at_idx').on(table.expiresAt),
    index('sessions_user_idx').on(table.userId),
  ],
);

export const cliLoginFlows = pgTable(
  'cli_login_flows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    flowTokenHash: text('flow_token_hash').notNull(),
    deviceCodeCiphertext: text('device_code_ciphertext'),
    userCode: text('user_code').notNull(),
    verificationUri: text('verification_uri').notNull(),
    verificationUriComplete: text('verification_uri_complete'),
    intervalSeconds: integer('interval_seconds').notNull(),
    lastPolledAt: at('last_polled_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    status: text('status').$type<'pending' | 'consumed'>().notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('cli_login_flows_token_hash_uq').on(table.flowTokenHash),
    index('cli_login_flows_expires_at_idx').on(table.expiresAt),
    check('cli_login_flows_status_check', sql`${table.status} in ('pending', 'consumed')`),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    repoUrl: text('repo_url'),
    sourcePaths: jsonb('source_paths').$type<string[]>(),
    defaultBranch: text('default_branch').notNull().default('main'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    archivedAt: at('archived_at'),
  },
  (table) => [
    uniqueIndex('projects_key_uq').on(table.key),
    index('projects_workspace_idx').on(table.workspaceId),
    index('projects_created_at_idx').on(table.createdAt),
    index('projects_created_by_idx').on(table.createdBy),
    index('projects_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
  ],
);

export const projectMembers = pgView('project_members', {
  projectId: uuid('project_id').notNull(),
  userId: uuid('user_id').notNull(),
  role: text('role').$type<ProjectRole>().notNull(),
  createdAt: createdAt(),
}).existing();

export const runners = pgTable(
  'runners',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    os: text('os').notNull(),
    arch: text('arch').notNull(),
    version: text('version').notNull(),
    capabilities: jsonb('capabilities').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    adapters: jsonb('adapters').$type<AdapterDescriptor[]>().notNull().default(sql`'[]'::jsonb`),
    maxConcurrentJobs: integer('max_concurrent_jobs'),
    cpuCores: integer('cpu_cores'),
    cpuLoadPercent: integer('cpu_load_percent'),
    memoryUsedBytes: bigint('memory_used_bytes', { mode: 'number' }),
    memoryTotalBytes: bigint('memory_total_bytes', { mode: 'number' }),
    status: text('status').$type<RunnerStatus>().notNull().default('offline'),
    lastSeenAt: at('last_seen_at'),
    batchPausedAt: at('batch_paused_at'),
    capacity: integer('capacity').notNull().default(1),
    revokedAt: at('revoked_at'),
    pinnedVersion: text('pinned_version'),
    autoUpdate: boolean('auto_update').notNull().default(true),
  },
  (table) => [
    uniqueIndex('runners_token_hash_uq').on(table.tokenHash),
    index('runners_owner_idx').on(table.ownerUserId),
    index('runners_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
    check('runners_capacity_check', sql`${table.capacity} >= 1`),
  ],
);

export const releases = pgTable(
  'releases',
  {
    version: text('version').primaryKey(),
    channel: text('channel').$type<Channel>().notNull(),
    protocolVersion: integer('protocol_version').notNull(),
    manifest: text('manifest').notNull(),
    signature: text('signature').notNull(),
    notes: text('notes').notNull().default(''),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }).notNull(),
    yanked: boolean('yanked').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [index('releases_channel_protocol_idx').on(table.channel, table.protocolVersion, table.yanked)],
);

export const runnerUpdateEvents = pgTable(
  'runner_update_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runnerId: uuid('runner_id')
      .notNull()
      .references(() => runners.id, { onDelete: 'cascade' }),
    fromVersion: text('from_version').notNull(),
    toVersion: text('to_version').notNull(),
    status: text('status').$type<UpdateStatus>().notNull(),
    reason: text('reason'),
    createdAt: createdAt(),
  },
  (table) => [index('runner_update_events_runner_created_idx').on(table.runnerId, table.createdAt)],
);

export const runnerRegistrationTokens = pgTable(
  'runner_registration_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('runner_registration_tokens_hash_uq').on(table.tokenHash),
    index('runner_registration_tokens_expires_idx').on(table.expiresAt),
    index('runner_registration_tokens_project_idx').on(table.projectId),
    index('runner_registration_tokens_created_by_idx').on(table.createdBy),
  ],
);

export const projectRunners = pgTable(
  'project_runners',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    runnerId: uuid('runner_id')
      .notNull()
      .references(() => runners.id, { onDelete: 'cascade' }),
    staleAt: at('stale_at'),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.runnerId] }),
    uniqueIndex('project_runners_runner_project_uq').on(table.runnerId, table.projectId),
  ],
);

export const intents = pgTable(
  'intents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'restrict' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    statement: text('statement').notNull(),
    status: text('status').$type<IntentStatus>().notNull().default('draft'),
    priority: text('priority').$type<IntentPriority>().notNull().default('normal'),
    workflowId: text('workflow_id').$type<WorkflowId>(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    acceptedAt: at('accepted_at'),
    pausedAt: at('paused_at'),
  },
  (table) => [
    index('intents_project_status_created_idx').on(table.projectId, table.status, table.createdAt),
    index('intents_workspace_created_idx').on(table.workspaceId, table.createdAt),
    index('intents_workspace_status_created_idx').on(table.workspaceId, table.status, table.createdAt),
    index('intents_created_at_idx').on(table.createdAt),
    index('intents_created_by_idx').on(table.createdBy),
    index('intents_status_created_idx').on(table.status, table.createdAt),
    index('intents_project_accepted_idx').on(table.projectId, table.acceptedAt),
    index('intents_title_trgm_idx').using('gin', table.title.op('gin_trgm_ops')),
    index('intents_statement_trgm_idx').using('gin', table.statement.op('gin_trgm_ops')),
  ],
);

export const intentProjects = pgTable(
  'intent_projects',
  {
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.intentId, table.projectId] }),
    uniqueIndex('intent_projects_intent_position_uq').on(table.intentId, table.position),
    index('intent_projects_project_idx').on(table.projectId),
  ],
);

export const intentRunnerGroups = pgTable(
  'intent_runner_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    runnerId: uuid('runner_id').references(() => runners.id, { onDelete: 'set null' }),
    position: integer('position').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('intent_runner_groups_intent_position_uq').on(table.intentId, table.position),
    uniqueIndex('intent_runner_groups_intent_id_uq').on(table.intentId, table.id),
    index('intent_runner_groups_intent_idx').on(table.intentId),
    index('intent_runner_groups_runner_idx').on(table.runnerId),
  ],
);

export const intentRunnerGroupProjects = pgTable(
  'intent_runner_group_projects',
  {
    intentId: uuid('intent_id').notNull(),
    groupId: uuid('group_id').notNull(),
    projectId: uuid('project_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.projectId] }),
    uniqueIndex('intent_runner_group_projects_intent_project_uq').on(
      table.intentId,
      table.projectId,
    ),
    index('intent_runner_group_projects_group_idx').on(table.groupId),
    foreignKey({
      columns: [table.intentId, table.groupId],
      foreignColumns: [intentRunnerGroups.intentId, intentRunnerGroups.id],
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.intentId, table.projectId],
      foreignColumns: [intentProjects.intentId, intentProjects.projectId],
    }).onDelete('cascade'),
  ],
);

export const intentMessages = pgTable(
  'intent_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    role: text('role').$type<'user' | 'assistant'>().notNull(),
    body: text('body').notNull(),
    authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [index('intent_messages_intent_created_idx').on(table.intentId, table.createdAt)],
);

export const specs = pgTable(
  'specs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    bodyMd: text('body_md').notNull(),
    status: text('status').$type<SpecStatus>().notNull().default('draft'),
    sha256: text('sha256').notNull(),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('specs_intent_version_uq').on(table.intentId, table.version),
    index('specs_intent_status_idx').on(table.intentId, table.status),
  ],
);

export const requirements = pgTable(
  'requirements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    specId: uuid('spec_id')
      .notNull()
      .references(() => specs.id, { onDelete: 'cascade' }),
    acId: text('ac_id').notNull(),
    text: text('text').notNull(),
    kind: text('kind').$type<'functional' | 'nonfunctional'>().notNull(),
    status: text('status').$type<'open' | 'met' | 'waived'>().notNull().default('open'),
  },
  (table) => [uniqueIndex('requirements_spec_ac_uq').on(table.specId, table.acId)],
);

export const dodRows = pgTable(
  'dod_rows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requirementId: uuid('requirement_id')
      .notNull()
      .references(() => requirements.id, { onDelete: 'cascade' }),
    testRef: text('test_ref'),
    probe: text('probe'),
    status: text('status').$type<'pending' | 'pass' | 'fail'>().notNull().default('pending'),
  },
  (table) => [index('dod_rows_requirement_idx').on(table.requirementId)],
);

export const decisions = pgTable(
  'decisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'restrict' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    intentId: uuid('intent_id').references(() => intents.id, { onDelete: 'set null' }),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    rationale: text('rationale'),
    alternatives: jsonb('alternatives').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    status: text('status').$type<DecisionStatus>().notNull().default('accepted'),
    supersedesId: uuid('supersedes_id').references((): AnyPgColumn => decisions.id, { onDelete: 'set null' }),
    authorKind: text('author_kind').notNull(),
    authorId: text('author_id').notNull(),
    evidence: text('evidence'),
    createdAt: createdAt(),
  },
  (table) => [
    index('decisions_project_created_idx').on(table.projectId, table.createdAt),
    index('decisions_workspace_created_idx').on(table.workspaceId, table.createdAt),
    index('decisions_intent_idx').on(table.intentId),
    index('decisions_supersedes_idx').on(table.supersedesId),
  ],
);

export const workspaceInvitations = pgTable(
  'workspace_invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: text('email'),
    role: text('role').$type<ProjectRole>().notNull(),
    tokenHash: text('token_hash').notNull(),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    expiresAt: at('expires_at').notNull(),
    acceptedAt: at('accepted_at'),
    acceptedBy: uuid('accepted_by').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: at('revoked_at'),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    uniqueIndex('workspace_invitations_token_hash_uq').on(table.tokenHash),
    index('workspace_invitations_workspace_created_idx').on(table.workspaceId, table.createdAt),
    check('workspace_invitations_role_check', sql`${table.role} in ('owner', 'editor', 'viewer')`),
  ],
);

export const escalations = pgTable(
  'escalations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    batchId: text('batch_id'),
    kind: text('kind').$type<QuestionKind>(),
    position: integer('position').notNull().default(0),
    stage: text('stage').notNull(),
    question: text('question').notNull(),
    context: text('context').notNull(),
    options: jsonb('options').$type<EscalationOption[]>().notNull().default(sql`'[]'::jsonb`),
    recommendation: text('recommendation'),
    defaultOption: text('default_option').notNull(),
    status: text('status').$type<EscalationStatus>().notNull().default('open'),
    answerOption: text('answer_option'),
    answerCustom: text('answer_custom'),
    answerNote: text('answer_note'),
    answeredBy: uuid('answered_by').references(() => users.id, { onDelete: 'set null' }),
    answeredAt: at('answered_at'),
    decisionId: uuid('decision_id').references(() => decisions.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [
    index('escalations_intent_status_idx').on(table.intentId, table.status),
    index('escalations_intent_batch_idx').on(table.intentId, table.batchId),
    index('escalations_answered_by_idx').on(table.answeredBy),
    index('escalations_decision_idx').on(table.decisionId),
    index('escalations_status_created_idx').on(table.status, table.createdAt),
  ],
);

export const stages = pgTable(
  'stages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<StageKind>().notNull(),
    status: text('status').$type<StageStatus>().notNull().default('pending'),
    attempt: integer('attempt').notNull().default(0),
    startedAt: at('started_at'),
    finishedAt: at('finished_at'),
    error: text('error'),
  },
  (table) => [
    index('stages_intent_status_idx').on(table.intentId, table.status),
    index('stages_intent_started_idx').on(table.intentId, table.startedAt),
  ],
);

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    stageId: uuid('stage_id').references(() => stages.id, { onDelete: 'set null' }),
    runnerId: uuid('runner_id').references(() => runners.id, { onDelete: 'set null' }),
    runtime: text('runtime').notNull(),
    status: text('status').$type<JobStatus>().notNull().default('queued'),
    lane: text('lane').$type<JobLane>().notNull().default('batch'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    result: jsonb('result').$type<Record<string, unknown>>(),
    leaseUntil: at('lease_until'),
    attempt: integer('attempt').notNull().default(0),
    runnerSeq: integer('runner_seq'),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdAt: createdAt(),
    startedAt: at('started_at'),
    finishedAt: at('finished_at'),
  },
  (table) => [
    index('jobs_intent_status_idx').on(table.intentId, table.status),
    index('jobs_status_created_idx').on(table.status, table.createdAt),
    index('jobs_lease_until_idx').on(table.leaseUntil),
    index('jobs_stage_idx').on(table.stageId),
    index('jobs_runner_idx').on(table.runnerId),
    check('jobs_lane_check', sql`${table.lane} in ('batch', 'interactive')`),
  ],
);

export const taskRuns = pgTable(
  'task_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    taskId: text('task_id').notNull(),
    workflowId: text('workflow_id').$type<WorkflowId>().notNull(),
    stageKind: text('stage_kind').$type<StageKind>().notNull(),
    ordinal: integer('ordinal').notNull(),
    attempt: integer('attempt').notNull().default(0),
    status: text('status').$type<StageStatus>().notNull().default('pending'),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    finishedAt: at('finished_at'),
  },
  (table) => [
    uniqueIndex('task_runs_intent_task_stage_attempt_uq').on(
      table.intentId,
      table.taskId,
      table.stageKind,
      table.attempt,
    ),
    index('task_runs_job_id_idx').on(table.jobId),
  ],
);

export const findings = pgTable(
  'findings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
    role: text('role').notNull(),
    acId: text('ac_id'),
    class: text('class').$type<FindingClass>().notNull(),
    severity: text('severity').$type<'blocking' | 'nit'>().notNull(),
    requirement: text('requirement').notNull(),
    evidence: text('evidence'),
    requiredChange: text('required_change'),
    status: text('status').$type<FindingStatus>().notNull().default('open'),
    round: integer('round').notNull().default(1),
  },
  (table) => [
    index('findings_intent_status_idx').on(table.intentId, table.status),
    index('findings_job_idx').on(table.jobId),
  ],
);

export const verdicts = pgTable(
  'verdicts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    decision: text('decision').$type<VerdictDecision>().notNull(),
    artifactSha256: text('artifact_sha256').notNull(),
    round: integer('round').notNull().default(1),
  },
  (table) => [index('verdicts_job_idx').on(table.jobId)],
);

export const artifacts = pgTable(
  'artifacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => intents.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    uri: text('uri').notNull(),
    sha256: text('sha256'),
    meta: jsonb('meta').$type<Record<string, unknown>>(),
  },
  (table) => [
    index('artifacts_intent_kind_idx').on(table.intentId, table.kind),
    index('artifacts_job_idx').on(table.jobId),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorKind: text('actor_kind').notNull(),
    actorId: text('actor_id').notNull(),
    action: text('action').notNull(),
    target: text('target'),
    meta: jsonb('meta').$type<Record<string, unknown>>(),
    at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [index('audit_log_at_idx').on(table.at), index('audit_log_action_idx').on(table.action)],
);

export const outbox = pgTable(
  'outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: at('next_attempt_at').notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [index('outbox_next_attempt_idx').on(table.nextAttemptAt)],
);

export const embeddingCache = pgTable(
  'embedding_cache',
  {
    contentSha256: text('content_sha256').primaryKey(),
    vector: jsonb('vector').$type<number[]>().notNull(),
    model: text('model').notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('embedding_cache_model_idx').on(table.model)],
);

export const memoryClaims = pgTable(
  'memory_claims',
  {
    id: uuid('id').primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    intentId: uuid('intent_id').references(() => intents.id, { onDelete: 'set null' }),
    key: text('key').notNull(),
    statement: text('statement').notNull(),
    probe: jsonb('probe').$type<MemoryProbe>().notNull(),
    expected: text('expected').notNull(),
    status: text('status').$type<ClaimStatus>().notNull().default('unverified'),
    codeRef: jsonb('code_ref').$type<MemoryCodeRef>(),
    verifiedBy: text('verified_by'),
    verifiedAt: at('verified_at'),
    commit: text('commit'),
    blobSha: text('blob_sha'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('memory_claims_project_key_uq').on(table.projectId, table.key),
    index('memory_claims_project_status_idx').on(table.projectId, table.status),
    index('memory_claims_intent_idx').on(table.intentId),
    index('memory_claims_key_trgm_idx').using('gin', table.key.op('gin_trgm_ops')),
    index('memory_claims_statement_trgm_idx').using('gin', table.statement.op('gin_trgm_ops')),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<NotificationKind>().notNull(),
    sourceId: uuid('source_id').notNull(),
    episodeKey: text('episode_key').notNull().default(''),
    title: text('title').notNull(),
    intentId: uuid('intent_id').references(() => intents.id, { onDelete: 'cascade' }),
    runnerId: uuid('runner_id').references(() => runners.id, { onDelete: 'set null' }),
    readAt: at('read_at'),
    resolvedAt: at('resolved_at'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('notifications_user_source_uq').on(
      table.userId,
      table.kind,
      table.sourceId,
      table.episodeKey,
    ),
    index('notifications_user_created_idx').on(table.userId, table.createdAt),
    index('notifications_user_unread_idx')
      .on(table.userId)
      .where(sql`${table.readAt} is null and ${table.resolvedAt} is null`),
    index('notifications_created_at_idx').on(table.createdAt),
    index('notifications_source_idx').on(table.kind, table.sourceId),
    index('notifications_intent_idx').on(table.intentId, table.kind),
    index('notifications_project_idx').on(table.projectId),
    index('notifications_runner_idx').on(table.runnerId),
    check(
      'notifications_kind_check',
      sql`${table.kind} in ('escalation', 'acceptance', 'gate_failed', 'runner_offline')`,
    ),
  ],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<NotificationKind>().notNull(),
    inAppEnabled: boolean('in_app_enabled').notNull().default(true),
    pushEnabled: boolean('push_enabled').notNull().default(true),
    telegramEnabled: boolean('telegram_enabled').notNull().default(false),
    emailEnabled: boolean('email_enabled').notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.kind] })],
);

export type DeliveryState = 'pending' | 'held' | 'sent' | 'failed' | 'skipped' | 'digested';

export const notificationSettings = pgTable('notification_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  quietHoursEnabled: boolean('quiet_hours_enabled').notNull().default(true),
  quietHoursStart: text('quiet_hours_start').notNull().default('22:00'),
  quietHoursEnd: text('quiet_hours_end').notNull().default('08:00'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    label: text('label'),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('push_subscriptions_endpoint_uq').on(table.endpoint),
    index('push_subscriptions_user_idx').on(table.userId),
  ],
);

export const telegramLinkCodes = pgTable(
  'telegram_link_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    consumedAt: at('consumed_at'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('telegram_link_codes_code_hash_uq').on(table.codeHash),
    index('telegram_link_codes_user_created_idx').on(table.userId, table.createdAt),
  ],
);

export const telegramLinks = pgTable(
  'telegram_links',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    chatId: text('chat_id').notNull(),
    username: text('username'),
    linkedAt: timestamp('linked_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('telegram_links_chat_id_uq').on(table.chatId)],
);

export const vapidKeys = pgTable('vapid_keys', {
  id: text('id').primaryKey().default('default'),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  createdAt: createdAt(),
});

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channel: text('channel').$type<NotificationChannel>().notNull(),
    kind: text('kind').$type<NotificationKind>().notNull(),
    status: text('status').$type<DeliveryState>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: at('next_attempt_at'),
    heldUntil: at('held_until'),
    sentAt: at('sent_at'),
    lastError: text('last_error'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('notification_deliveries_notification_channel_uq').on(table.notificationId, table.channel),
    index('notification_deliveries_status_next_idx').on(table.status, table.nextAttemptAt),
    index('notification_deliveries_user_status_idx').on(table.userId, table.status),
    check(
      'notification_deliveries_channel_check',
      sql`${table.channel} in ('push', 'telegram', 'email')`,
    ),
    check(
      'notification_deliveries_status_check',
      sql`${table.status} in ('pending', 'held', 'sent', 'failed', 'skipped', 'digested')`,
    ),
  ],
);

export type MemoryClaimRow = typeof memoryClaims.$inferSelect;
export type NotificationRow = typeof notifications.$inferSelect;
export type NotificationPreferenceRow = typeof notificationPreferences.$inferSelect;

export const agents = pgTable(
  'agents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    role: text('role').notNull().default(''),
    description: text('description').notNull().default(''),
    goal: text('goal').notNull(),
    stages: text('stages').array().$type<StageKind[]>().notNull().default(sql`'{}'::text[]`),
    stacks: text('stacks').array().$type<StackId[]>().notNull().default(sql`'{}'::text[]`),
    enabled: boolean('enabled').notNull().default(true),
    builtin: boolean('builtin').notNull().default(false),
    fallback: boolean('fallback').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('agents_slug_uq').on(table.slug),
    uniqueIndex('agents_fallback_uq').on(table.fallback).where(sql`${table.fallback}`),
    index('agents_sort_idx').on(table.sortOrder, table.slug),
  ],
);

export const skills = pgTable(
  'skills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    body: text('body').notNull(),
    builtin: boolean('builtin').notNull().default(false),
    sourceUrl: text('source_url'),
    sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('skills_slug_uq').on(table.slug)],
);

export const agentSkills = pgTable(
  'agent_skills',
  {
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.agentId, table.skillId] }),
    index('agent_skills_skill_idx').on(table.skillId),
  ],
);

export type AgentRow = typeof agents.$inferSelect;
export type SkillRow = typeof skills.$inferSelect;
export type AgentSkillRow = typeof agentSkills.$inferSelect;

export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type CliLoginFlowRow = typeof cliLoginFlows.$inferSelect;
export type WorkspaceRow = typeof workspaces.$inferSelect;
export type WorkspaceMemberRow = typeof workspaceMembers.$inferSelect;
export type ProjectRow = typeof projects.$inferSelect;
export type ProjectMemberRow = typeof projectMembers.$inferSelect;
export type RunnerRow = typeof runners.$inferSelect;
export type ReleaseRow = typeof releases.$inferSelect;
export type RunnerUpdateEventRow = typeof runnerUpdateEvents.$inferSelect;
export type IntentRow = typeof intents.$inferSelect;
export type IntentMessageRow = typeof intentMessages.$inferSelect;
export type SpecRow = typeof specs.$inferSelect;
export type RequirementRow = typeof requirements.$inferSelect;
export type DodRowRow = typeof dodRows.$inferSelect;
export type DecisionRow = typeof decisions.$inferSelect;
export type EscalationRow = typeof escalations.$inferSelect;
export type StageRow = typeof stages.$inferSelect;
export type TaskRunRow = typeof taskRuns.$inferSelect;
export type JobRow = typeof jobs.$inferSelect;
export type FindingRow = typeof findings.$inferSelect;
export type VerdictRow = typeof verdicts.$inferSelect;
export type ArtifactRow = typeof artifacts.$inferSelect;

export type NotificationSettingsRow = typeof notificationSettings.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type TelegramLinkCodeRow = typeof telegramLinkCodes.$inferSelect;
export type TelegramLinkRow = typeof telegramLinks.$inferSelect;
export type VapidKeyRow = typeof vapidKeys.$inferSelect;
export type NotificationDeliveryRow = typeof notificationDeliveries.$inferSelect;
