import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { ReplaceRunnerGroupsInput, RunnerGroup } from '@intentra/contracts';
import type { Database, DatabaseTransaction, QueryExecutor } from '../db/client.js';
import { HttpError } from '../errors.js';
import {
  intentProjects,
  intentRunnerGroupProjects,
  intentRunnerGroups,
  intents,
  projectRunners,
  projects,
  runners,
  type IntentRow,
} from '../db/schema.js';
import { recordAudit } from '../services/audit.js';
import type { EventBus } from '../events/bus.js';

type RunnerGroupRow = typeof intentRunnerGroups.$inferSelect;

export interface RunnerGroupActor {
  readonly kind: 'user' | 'agent' | 'system';
  readonly id: string;
}

export interface RunnerGroupDeps {
  readonly db: Database;
  readonly events: EventBus;
}

const auditKind = (actor: RunnerGroupActor): 'user' | 'runner' | 'system' =>
  actor.kind === 'user' ? 'user' : actor.kind === 'agent' ? 'runner' : 'system';

const publishIntentUpdated = (events: EventBus, intent: IntentRow): void => {
  events.publish({
    type: 'intent.updated',
    projectId: intent.projectId,
    workspaceId: intent.workspaceId,
    data: { id: intent.id, status: intent.status },
  });
};

const REPLACE_MESSAGE = 'Every intent scope project must belong to exactly one group';
const SCOPE_MESSAGE = 'Every group project must belong to the intent scope';
const GROUP_ID_MESSAGE = 'Every runner group id must belong to the intent and be sent once';
const PIN_MESSAGE = 'The pinned runner is not bound to every project of the group';

interface GroupProjectRow {
  readonly groupId: string;
  readonly projectId: string;
  readonly key: string;
  readonly name: string;
}

const scopeRows = async (
  db: QueryExecutor,
  intentId: string,
): Promise<readonly { readonly projectId: string; readonly key: string }[]> =>
  db
    .select({ projectId: intentProjects.projectId, key: projects.key })
    .from(intentProjects)
    .innerJoin(projects, eq(projects.id, intentProjects.projectId))
    .where(eq(intentProjects.intentId, intentId))
    .orderBy(asc(intentProjects.position));

const groupProjectRows = async (
  db: QueryExecutor,
  intentId: string,
): Promise<readonly GroupProjectRow[]> =>
  db
    .select({
      groupId: intentRunnerGroupProjects.groupId,
      projectId: intentRunnerGroupProjects.projectId,
      key: projects.key,
      name: projects.name,
    })
    .from(intentRunnerGroupProjects)
    .innerJoin(
      intentProjects,
      and(
        eq(intentProjects.intentId, intentRunnerGroupProjects.intentId),
        eq(intentProjects.projectId, intentRunnerGroupProjects.projectId),
      ),
    )
    .innerJoin(projects, eq(projects.id, intentRunnerGroupProjects.projectId))
    .where(eq(intentRunnerGroupProjects.intentId, intentId))
    .orderBy(asc(intentProjects.position));

const activeBindings = async (
  db: QueryExecutor,
  projectIds: readonly string[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> => {
  const bindings = new Map<string, Set<string>>();
  if (projectIds.length === 0) return bindings;
  const rows = await db
    .select({ projectId: projectRunners.projectId, runnerId: projectRunners.runnerId })
    .from(projectRunners)
    .innerJoin(projects, eq(projects.id, projectRunners.projectId))
    .where(
      and(
        inArray(projectRunners.projectId, [...projectIds]),
        isNull(projectRunners.staleAt),
        isNull(projects.archivedAt),
      ),
    );
  for (const row of rows) {
    const set = bindings.get(row.projectId) ?? new Set<string>();
    set.add(row.runnerId);
    bindings.set(row.projectId, set);
  }
  return bindings;
};

type RunnerView = { readonly id: string; readonly name: string; readonly status: string; readonly revokedAt: Date | null };

const runnerRows = async (
  db: QueryExecutor,
  runnerIds: readonly string[],
): Promise<ReadonlyMap<string, RunnerView>> => {
  if (runnerIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: runners.id,
      name: runners.name,
      status: runners.status,
      revokedAt: runners.revokedAt,
    })
    .from(runners)
    .where(inArray(runners.id, [...runnerIds]));
  return new Map(rows.map((row) => [row.id, row]));
};

const groupView = (
  row: RunnerGroupRow,
  groupProjects: readonly GroupProjectRow[],
  bindings: ReadonlyMap<string, ReadonlySet<string>>,
  runner: RunnerView | undefined,
): RunnerGroup => {
  const projectIds = groupProjects.map((project) => project.projectId);
  const eligibleRunnerIds =
    projectIds.length === 0
      ? []
      : [
          ...new Set(
            [...bindings.values()]
              .flatMap((set) => [...set])
              .filter((runnerId) =>
                projectIds.every((projectId) => bindings.get(projectId)?.has(runnerId) === true),
              ),
          ),
        ].sort();
  const pinned = row.runnerId === null ? undefined : runner;
  const state: RunnerGroup['state'] =
    row.runnerId === null
      ? 'auto'
      : pinned === undefined || pinned.revokedAt !== null
        ? 'waiting'
        : projectIds.some((projectId) => bindings.get(projectId)?.has(row.runnerId ?? '') !== true)
          ? 'waiting'
          : pinned.status === 'online'
            ? 'pinned'
            : 'waiting';
  const reason: RunnerGroup['reason'] =
    state !== 'waiting'
      ? null
      : pinned === undefined || pinned.revokedAt !== null
        ? 'runner_revoked'
        : projectIds.some((projectId) => bindings.get(projectId)?.has(row.runnerId ?? '') !== true)
          ? 'runner_unbound'
          : 'runner_offline';
  return {
    id: row.id,
    position: row.position,
    state,
    reason,
    runner: pinned === undefined ? null : { id: pinned.id, name: pinned.name },
    projects: groupProjects.map((project) => ({
      id: project.projectId,
      key: project.key,
      name: project.name,
    })),
    eligibleRunnerIds,
  };
};

export async function runnerGroupsOf(db: Database, intentId: string): Promise<readonly RunnerGroup[]> {
  const [rows, projectsByGroup, scope] = await Promise.all([
    db
      .select()
      .from(intentRunnerGroups)
      .where(eq(intentRunnerGroups.intentId, intentId))
      .orderBy(asc(intentRunnerGroups.position)),
    groupProjectRows(db, intentId),
    scopeRows(db, intentId),
  ]);
  if (rows.length === 0) return [];
  const byGroup = new Map<string, GroupProjectRow[]>();
  for (const project of projectsByGroup) {
    const list = byGroup.get(project.groupId) ?? [];
    list.push(project);
    byGroup.set(project.groupId, list);
  }
  const projectIds = scope.map((project) => project.projectId);
  const bindings = await activeBindings(db, projectIds);
  const runnerIds = [
    ...new Set([
      ...rows.flatMap((row) => (row.runnerId === null ? [] : [row.runnerId])),
      ...[...bindings.values()].flatMap((set) => [...set]),
    ]),
  ];
  const runnerById = await runnerRows(db, runnerIds);
  return rows.map((row) =>
    groupView(row, byGroup.get(row.id) ?? [], bindings, row.runnerId === null ? undefined : runnerById.get(row.runnerId)),
  );
}

const pinnedBindingCount = async (
  tx: DatabaseTransaction,
  runnerId: string,
  projectIds: readonly string[],
): Promise<number> => {
  const rows = await tx
    .select({ projectId: projectRunners.projectId })
    .from(projectRunners)
    .innerJoin(projects, eq(projects.id, projectRunners.projectId))
    .where(
      and(
        eq(projectRunners.runnerId, runnerId),
        inArray(projectRunners.projectId, [...projectIds]),
        isNull(projectRunners.staleAt),
        isNull(projects.archivedAt),
      ),
    );
  return rows.length;
};

export async function replaceRunnerGroups(
  deps: RunnerGroupDeps,
  actor: RunnerGroupActor,
  intent: IntentRow,
  input: ReplaceRunnerGroupsInput,
): Promise<readonly RunnerGroup[]> {
  await deps.db.transaction(async (tx) => {
    await tx.select({ id: intents.id }).from(intents).where(eq(intents.id, intent.id)).for('update');
    const scope = await scopeRows(tx, intent.id);
    const scopeIds = new Set(scope.map((project) => project.projectId));
    const existing = await tx
      .select({ id: intentRunnerGroups.id })
      .from(intentRunnerGroups)
      .where(eq(intentRunnerGroups.intentId, intent.id));
    const existingIds = new Set(existing.map((row) => row.id));
    const seenProjects = new Set<string>();
    const seenGroupIds = new Set<string>();
    for (const group of input.groups) {
      if (group.id !== undefined) {
        if (!existingIds.has(group.id) || seenGroupIds.has(group.id)) {
          throw new HttpError('VALIDATION', GROUP_ID_MESSAGE);
        }
        seenGroupIds.add(group.id);
      }
      for (const projectId of group.projectIds) {
        if (!scopeIds.has(projectId)) throw new HttpError('VALIDATION', SCOPE_MESSAGE);
        if (seenProjects.has(projectId)) throw new HttpError('VALIDATION', REPLACE_MESSAGE);
        seenProjects.add(projectId);
      }
    }
    if (seenProjects.size !== scopeIds.size) throw new HttpError('VALIDATION', REPLACE_MESSAGE);
    for (const group of input.groups) {
      if (group.runnerId === null) continue;
      const bound = await pinnedBindingCount(tx, group.runnerId, group.projectIds);
      if (bound !== group.projectIds.length) throw new HttpError('VALIDATION', PIN_MESSAGE);
    }
    await tx.delete(intentRunnerGroups).where(eq(intentRunnerGroups.intentId, intent.id));
    for (const [position, group] of input.groups.entries()) {
      const [inserted] = await tx
        .insert(intentRunnerGroups)
        .values({
          ...(group.id === undefined ? {} : { id: group.id }),
          intentId: intent.id,
          runnerId: group.runnerId,
          position,
        })
        .returning({ id: intentRunnerGroups.id });
      if (inserted === undefined) throw new Error('replaceRunnerGroups: insert returned no row');
      await tx.insert(intentRunnerGroupProjects).values(
        group.projectIds.map((projectId) => ({
          intentId: intent.id,
          groupId: inserted.id,
          projectId,
        })),
      );
    }
    await recordAudit(tx, {
      actorKind: auditKind(actor),
      actorId: actor.id,
      action: 'intent.runner_groups.update',
      target: intent.id,
      meta: { groups: input.groups.length },
    });
  });
  publishIntentUpdated(deps.events, intent);
  return runnerGroupsOf(deps.db, intent.id);
}

export async function continueOnAuto(
  deps: RunnerGroupDeps,
  actor: RunnerGroupActor,
  intent: IntentRow,
  groupId: string,
): Promise<readonly RunnerGroup[]> {
  await deps.db.transaction(async (tx) => {
    await tx.select({ id: intents.id }).from(intents).where(eq(intents.id, intent.id)).for('update');
    const [group] = await tx
      .select()
      .from(intentRunnerGroups)
      .where(and(eq(intentRunnerGroups.id, groupId), eq(intentRunnerGroups.intentId, intent.id)));
    if (group === undefined) throw new HttpError('NOT_FOUND', 'Runner group not found');
    if (group.runnerId !== null) {
      await tx
        .update(intentRunnerGroups)
        .set({ runnerId: null })
        .where(eq(intentRunnerGroups.id, group.id));
    }
    await recordAudit(tx, {
      actorKind: auditKind(actor),
      actorId: actor.id,
      action: 'intent.runner_groups.continue_on_auto',
      target: intent.id,
      meta: { groups: 1 },
    });
  });
  publishIntentUpdated(deps.events, intent);
  return runnerGroupsOf(deps.db, intent.id);
}

export interface ScopeGroupPartition {
  readonly groups: readonly {
    readonly id: string;
    readonly runnerId: string | null;
    readonly position: number;
  }[];
  readonly relations: readonly { readonly groupId: string; readonly projectId: string }[];
}

export const captureScopeGroups = async (
  db: QueryExecutor,
  intentId: string,
): Promise<ScopeGroupPartition> => {
  const groups = await db
    .select({
      id: intentRunnerGroups.id,
      runnerId: intentRunnerGroups.runnerId,
      position: intentRunnerGroups.position,
    })
    .from(intentRunnerGroups)
    .where(eq(intentRunnerGroups.intentId, intentId))
    .orderBy(asc(intentRunnerGroups.position));
  const relations = await db
    .select({
      groupId: intentRunnerGroupProjects.groupId,
      projectId: intentRunnerGroupProjects.projectId,
    })
    .from(intentRunnerGroupProjects)
    .where(eq(intentRunnerGroupProjects.intentId, intentId));
  return { groups, relations };
};

export async function reconcileScopeGroups(
  tx: DatabaseTransaction,
  intentId: string,
  projectIds: readonly string[],
  partition: ScopeGroupPartition,
): Promise<void> {
  const groupIdByProject = new Map(partition.relations.map((row) => [row.projectId, row.groupId]));
  const assigned = new Map<string, string>();
  const surviving: ScopeGroupPartition['groups'][number][] = [];
  for (const group of partition.groups) {
    const projects = projectIds.filter((projectId) => groupIdByProject.get(projectId) === group.id);
    if (projects.length === 0) continue;
    surviving.push(group);
    for (const projectId of projects) assigned.set(projectId, group.id);
  }
  const unassigned = projectIds.filter((projectId) => !assigned.has(projectId));
  await tx.delete(intentRunnerGroups).where(eq(intentRunnerGroups.intentId, intentId));
  for (const [position, group] of surviving.entries()) {
    await tx.insert(intentRunnerGroups).values({
      id: group.id,
      intentId,
      runnerId: group.runnerId,
      position,
    });
  }
  let target = surviving.find((group) => group.runnerId === null)?.id;
  if (unassigned.length > 0 && target === undefined) {
    const [created] = await tx
      .insert(intentRunnerGroups)
      .values({ intentId, runnerId: null, position: surviving.length })
      .returning({ id: intentRunnerGroups.id });
    if (created === undefined) throw new Error('reconcileScopeGroups: insert returned no row');
    target = created.id;
  }
  if (target !== undefined) {
    for (const projectId of unassigned) assigned.set(projectId, target);
  }
  const relationValues = projectIds.flatMap((projectId) => {
    const groupId = assigned.get(projectId);
    return groupId === undefined ? [] : [{ intentId, groupId, projectId }];
  });
  if (relationValues.length > 0) {
    await tx.insert(intentRunnerGroupProjects).values(relationValues);
  }
}
