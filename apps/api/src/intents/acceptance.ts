import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  JobPayloadSchema,
  PlanSchema,
  VerifyReportSchema,
  type Acceptance,
  type AcceptanceProjectCheck,
  type AcceptanceProjectTask,
  type DodResult,
  type PlanTask,
  type VerifyReport,
} from '@intentra/contracts';
import type { Database, QueryExecutor } from '../db/client.js';
import {
  dodRows,
  intentProjects,
  intents,
  jobs,
  projects,
  projectRunners,
  requirements,
  runners,
  specs,
  type DodRowRow,
  type JobRow,
  type RequirementRow,
  type SpecRow,
} from '../db/schema.js';
import { toRequirementDto } from '../dto.js';
import { taskWorkflowStages } from '../workflows/catalog.js';
import { readArtifactMeta } from './artifacts.js';
import { requirementProjectFields, requirementProjectFieldsOf } from './project-fields.js';

const currentSpec = async (db: QueryExecutor, intentId: string): Promise<SpecRow | null> => {
  const [spec] = await db
    .select()
    .from(specs)
    .where(eq(specs.intentId, intentId))
    .orderBy(desc(specs.version))
    .limit(1);
  return spec ?? null;
};

const specRequirements = async (db: QueryExecutor, specId: string): Promise<readonly RequirementRow[]> =>
  db.select().from(requirements).where(eq(requirements.specId, specId));

const requirementDodRows = async (
  db: QueryExecutor,
  requirementRows: readonly RequirementRow[],
): Promise<readonly DodRowRow[]> => {
  const ids = requirementRows.map((requirement) => requirement.id);
  return ids.length === 0 ? [] : db.select().from(dodRows).where(inArray(dodRows.requirementId, ids));
};


export interface TaskVerifyEntry {
  readonly job: JobRow;
  readonly report: VerifyReport | null;
}

export async function latestTaskVerifyReports(
  db: Database,
  intentId: string,
): Promise<Map<string, TaskVerifyEntry>> {
  const rows = await db
    .select({ job: jobs })
    .from(jobs)
    .where(
      and(
        eq(jobs.intentId, intentId),
        sql`${jobs.payload}->>'kind' = 'verify'`,
        sql`${jobs.payload}->>'taskId' IS NOT NULL`,
      ),
    )
    .orderBy(desc(jobs.createdAt), desc(jobs.id));
  const byTask = new Map<string, TaskVerifyEntry>();
  for (const row of rows) {
    const taskId = typeof row.job.payload.taskId === 'string' ? row.job.payload.taskId : null;
    if (taskId === null || byTask.has(taskId)) continue;
    const candidate = row.job.result === null ? undefined : (row.job.result.report ?? row.job.result);
    const parsed = VerifyReportSchema.safeParse(candidate);
    byTask.set(taskId, { job: row.job, report: parsed.success ? parsed.data : null });
  }
  return byTask;
}

const verifyProblems = (report: VerifyReport): number =>
  report.gates.filter((gate) => gate.status === 'fail').length +
  report.claims.filter((claim) => claim.status === 'contradicted').length +
  report.dodRows.filter((row) => row.status === 'fail').length;

interface ScopeProject {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

const scopeProjects = async (db: Database, intentId: string): Promise<readonly ScopeProject[]> =>
  db
    .select({ id: intentProjects.projectId, key: projects.key, name: projects.name })
    .from(intentProjects)
    .innerJoin(projects, eq(projects.id, intentProjects.projectId))
    .where(eq(intentProjects.intentId, intentId))
    .orderBy(intentProjects.position);

const planTasksOf = async (db: Database, intentId: string): Promise<readonly PlanTask[]> => {
  const meta = await readArtifactMeta(db, intentId, 'plan');
  if (meta === null) return [];
  const parsed = PlanSchema.safeParse(meta);
  return parsed.success ? parsed.data.tasks : [];
};

const taskCheck = (task: PlanTask, verifies: ReadonlyMap<string, TaskVerifyEntry>): AcceptanceProjectTask => {
  if (!taskWorkflowStages(task.workflow).includes('verify')) {
    return { taskId: task.id, title: task.title, verify: 'not_required' };
  }
  const entry = verifies.get(task.id);
  if (entry === undefined) return { taskId: task.id, title: task.title, verify: 'waiting' };
  if (entry.report === null) return { taskId: task.id, title: task.title, verify: 'failed' };
  if (verifyProblems(entry.report) > 0) return { taskId: task.id, title: task.title, verify: 'failed' };
  return {
    taskId: task.id,
    title: task.title,
    verify: entry.job.status === 'succeeded' ? 'passed' : 'waiting',
  };
};

export async function projectChecksOf(
  db: Database,
  intentId: string,
): Promise<readonly AcceptanceProjectCheck[]> {
  const scope = await scopeProjects(db, intentId);
  if (scope.length === 0) return [];
  const [intentRow] = await db
    .select({ projectId: intents.projectId })
    .from(intents)
    .where(eq(intents.id, intentId))
    .limit(1);
  const anchorId = intentRow?.projectId ?? null;
  const [tasks, verifies, activeJobRows, onlineRows] = await Promise.all([
    planTasksOf(db, intentId),
    latestTaskVerifyReports(db, intentId),
    db
      .select({ payload: jobs.payload })
      .from(jobs)
      .where(and(eq(jobs.intentId, intentId), inArray(jobs.status, ['queued', 'offered']))),
    db
      .select({ projectId: projectRunners.projectId })
      .from(projectRunners)
      .innerJoin(runners, eq(runners.id, projectRunners.runnerId))
      .innerJoin(projects, eq(projects.id, projectRunners.projectId))
      .where(
        and(
          isNull(projectRunners.staleAt),
          isNull(runners.revokedAt),
          eq(runners.status, 'online'),
          isNull(projects.archivedAt),
        ),
      ),
  ]);
  const online = new Set(onlineRows.map((row) => row.projectId));
  const queuedByProject = new Map<string, number>();
  for (const row of activeJobRows) {
    const parsed = JobPayloadSchema.safeParse(row.payload);
    const projectId = parsed.success && parsed.data.projectId !== undefined ? parsed.data.projectId : anchorId;
    if (projectId === null) continue;
    queuedByProject.set(projectId, (queuedByProject.get(projectId) ?? 0) + 1);
  }
  const hasVerifyReport = verifies.size > 0;
  return scope.map((project) => {
    const projectTasks = tasks.filter(
      (task) => task.projectId === project.id || (task.projectId === undefined && project.id === anchorId),
    );
    const checks = projectTasks.map((task) => taskCheck(task, verifies));
    const failed = checks.some((check) => check.verify === 'failed');
    const waiting = checks.some((check) => check.verify === 'waiting');
    const queued = (queuedByProject.get(project.id) ?? 0) > 0;
    const idle = !hasVerifyReport && activeJobRows.length === 0;
    const state: AcceptanceProjectCheck['state'] = failed
      ? 'failed'
      : idle
        ? 'passed'
        : (queued && !online.has(project.id)) || waiting
          ? 'waiting'
          : 'passed';
    const reason: AcceptanceProjectCheck['reason'] = failed
      ? 'verify_failed'
      : state !== 'waiting'
        ? null
        : queued && !online.has(project.id)
          ? 'no_runner'
          : 'verify_pending';
    return {
      projectId: project.id,
      projectKey: project.key,
      projectName: project.name,
      state,
      reason,
      tasks: checks,
    };
  });
}

export async function acceptanceOf(db: Database, intentId: string): Promise<Acceptance | null> {
  const spec = await currentSpec(db, intentId);
  if (spec === null) return null;
  const requirementRows = await specRequirements(db, spec.id);
  const requirementById = new Map(requirementRows.map((requirement) => [requirement.id, requirement]));
  const [dodRowRows, fields, projects] = await Promise.all([
    requirementDodRows(db, requirementRows),
    requirementProjectFields(db, intentId),
    projectChecksOf(db, intentId),
  ]);
  return {
    spec: { id: spec.id, version: spec.version },
    requirements: requirementRows.map((row) =>
      toRequirementDto(row, requirementProjectFieldsOf(row.acId, fields)),
    ),
    dodRows: dodRowRows.map((row) => {
      const acId = requirementById.get(row.requirementId)?.acId ?? '';
      const projectFields = requirementProjectFieldsOf(acId, fields);
      return {
        id: row.id,
        requirementId: row.requirementId,
        acId,
        testRef: row.testRef,
        probe: row.probe,
        status: row.status,
        projectIds: [...projectFields.projectIds],
        projectKeys: [...projectFields.projectKeys],
      };
    }),
    met: requirementRows.filter((requirement) => requirement.status === 'met').length,
    total: requirementRows.length,
    projects: [...projects],
  };
}

export async function applyVerifyReport(
  db: QueryExecutor,
  intentId: string,
  report: VerifyReport,
): Promise<void> {
  const spec = await currentSpec(db, intentId);
  if (spec === null) return;
  const requirementRows = await specRequirements(db, spec.id);
  if (requirementRows.length === 0) return;
  const specDodRows = await requirementDodRows(db, requirementRows);
  const ownRows = new Map(specDodRows.map((row) => [row.id, row]));
  const reported = new Map<string, DodResult>();
  for (const result of report.dodRows) {
    if (ownRows.has(result.dodRowId)) reported.set(result.dodRowId, result);
  }
  if (reported.size === 0) return;
  const finalStatus = new Map<string, 'pending' | 'pass' | 'fail'>(
    specDodRows.map((row) => [row.id, row.status]),
  );
  for (const [dodRowId, result] of reported) {
    if (result.status === 'skipped') continue;
    finalStatus.set(dodRowId, result.status);
    await db.update(dodRows).set({ status: result.status }).where(eq(dodRows.id, dodRowId));
  }
  const touched = new Set<string>();
  for (const dodRowId of reported.keys()) {
    const own = ownRows.get(dodRowId);
    if (own !== undefined) touched.add(own.requirementId);
  }
  for (const requirement of requirementRows) {
    if (!touched.has(requirement.id) || requirement.status === 'waived') continue;
    const rows = specDodRows.filter((row) => row.requirementId === requirement.id);
    const met = rows.length > 0 && rows.every((row) => finalStatus.get(row.id) === 'pass');
    const status = met ? 'met' : 'open';
    if (status !== requirement.status) {
      await db.update(requirements).set({ status }).where(eq(requirements.id, requirement.id));
    }
  }
}

export async function resetAcceptance(db: QueryExecutor, intentId: string): Promise<void> {
  const spec = await currentSpec(db, intentId);
  if (spec === null) return;
  const requirementRows = await specRequirements(db, spec.id);
  const activeRequirementIds = requirementRows
    .filter((requirement) => requirement.status !== 'waived')
    .map((requirement) => requirement.id);
  if (activeRequirementIds.length > 0) {
    await db
      .update(dodRows)
      .set({ status: 'pending' })
      .where(inArray(dodRows.requirementId, activeRequirementIds));
  }
  const resetRequirementIds = requirementRows
    .filter((requirement) => requirement.status === 'open' || requirement.status === 'met')
    .map((requirement) => requirement.id);
  if (resetRequirementIds.length > 0) {
    await db
      .update(requirements)
      .set({ status: 'open' })
      .where(and(inArray(requirements.id, resetRequirementIds)));
  }
}
