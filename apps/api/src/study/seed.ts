import type { IntentCard, ProjectSources } from '@intentra/contracts';
import type { QueryExecutor } from '../db/client.js';
import {
  intents,
  stages,
  type IntentRow,
  type JobRow,
  type ProjectRow,
  type StageRow,
} from '../db/schema.js';
import { writeArtifact } from '../intents/artifacts.js';
import { INTENT_CARD_ARTIFACT, type Actor } from '../intents/service.js';
import { resolveAgentContext, withJobAgent } from '../orchestrator/agent-context.js';
import { insertJob } from '../orchestrator/jobs.js';
import { studyPrompt, type StudyClaimRef } from '../orchestrator/prompts.js';
import { recordAudit } from '../services/audit.js';
import { STUDY_SOURCES_ARTIFACT } from './sources.js';

const NO_REPOSITORY = 'the project has no repository';
export { STUDY_SOURCES_ARTIFACT };

type StudyProject = Pick<ProjectRow, 'id' | 'key' | 'name' | 'repoUrl'>;

export type StudyAuditAction = 'study.create' | 'study.refresh';

export interface StudySeedOptions {
  readonly project: StudyProject;
  readonly actor: Actor;
  readonly sources: ProjectSources;
  readonly existingClaims: readonly StudyClaimRef[];
  readonly now: Date;
  readonly auditAction?: StudyAuditAction;
}

export interface StudySeed {
  readonly intent: IntentRow;
  readonly stage: StageRow;
  readonly job: JobRow | null;
}

const studyCard = (project: StudyProject): IntentCard => ({
  kind: 'research',
  purpose:
    project.repoUrl === null
      ? `Seed project memory for ${project.name} so the next intent starts with context.`
      : `Seed project memory for ${project.name} from its repository so the next intent starts with context.`,
  expectedOutcome: `Source-linked claims about ${project.name}, each pointing at a file in the source set.`,
  alternatives: [
    'write the first claims by hand',
    'leave memory empty until another stage records a claim',
  ],
  objective:
    project.repoUrl === null
      ? `Record what ${project.name} is and how it works as source-linked claims.`
      : `Record what ${project.name} is and how it works as source-linked claims from ${project.repoUrl}.`,
  users: [`the team working in ${project.name}`],
  jobs: [
    'read the repository structure, the README, the agent guide and the documentation',
    'record claims that point at the files they came from',
  ],
  inScope: ['the configured source set', 'the repository README, agent guide and documentation'],
  outOfScope: ['files outside the source set', 'external sources'],
  constraints: ['every claim points at a file inside the source set', 'the study changes no file'],
  successSignals: ['every claim names a file that exists in the source set'],
  assumptions: [],
  risks: ['the repository may be empty or unreadable'],
  openQuestions: [],
});

const auditActorKind = (actor: Actor): 'user' | 'runner' | 'system' =>
  actor.kind === 'user' ? 'user' : actor.kind === 'agent' ? 'runner' : 'system';

export async function createStudyIntent(
  executor: QueryExecutor,
  options: StudySeedOptions,
): Promise<StudySeed> {
  const { project, actor, sources, existingClaims, now } = options;
  const auditAction = options.auditAction ?? 'study.create';
  const repository = project.repoUrl;
  const [intent] = await executor
    .insert(intents)
    .values({
      projectId: project.id,
      title: `Study ${project.name}`,
      statement:
        repository === null
          ? `Study ${project.name} (${project.key}) and record what the project is and how it works as claims in project memory.`
          : `Study ${project.name} (${project.key}) from ${repository} and record what the project is and how it works as claims in project memory.`,
      status: 'clarifying',
      workflowId: 'study',
      createdBy: actor.id,
    })
    .returning();
  if (!intent) throw new Error('study intent insert returned no row');
  await writeArtifact(executor, {
    intentId: intent.id,
    kind: INTENT_CARD_ARTIFACT,
    meta: { ...studyCard(project) },
  });
  await writeArtifact(executor, {
    intentId: intent.id,
    kind: STUDY_SOURCES_ARTIFACT,
    meta: { sources },
  });

  const [stage] = await executor
    .insert(stages)
    .values(
      repository === null
        ? {
            intentId: intent.id,
            kind: 'research',
            status: 'failed',
            startedAt: now,
            finishedAt: now,
            error: NO_REPOSITORY,
          }
        : { intentId: intent.id, kind: 'research', status: 'pending' },
    )
    .returning();
  if (!stage) throw new Error('study stage insert returned no row');

  let job: JobRow | null = null;
  if (repository !== null) {
    const agent = await resolveAgentContext(executor, { stage: 'research' });
    const payload = withJobAgent(
      {
        kind: 'research',
        prompt: studyPrompt({
          project,
          repository,
          sources,
          existingClaims,
          agentSection: agent.agentSection,
        }),
        context: '',
        limits: { timeoutSeconds: 3600 },
        isolation: 'shared',
        dependsOn: [],
        gateCriteria: [],
      },
      agent,
    );
    job = await insertJob(executor, intent, stage, payload, now);
  }

  await recordAudit(executor, {
    actorKind: auditActorKind(actor),
    actorId: actor.id,
    action: auditAction,
    target: project.key,
    meta: { intentId: intent.id },
  });
  return { intent, stage, job };
}
