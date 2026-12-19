import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Evidence, Intent, IntentStatus, NotificationList, Plan } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProject,
  seedProjectInWorkspace,
  seedSession,
  seedUser,
  sha256,
  type Harness,
} from './harness.js';
import {
  dodRows,
  intentProjects,
  intents,
  jobs,
  notifications,
  requirements,
  specs,
  stages,
  workspaces,
  type IntentRow,
  type NotificationRow,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { writeArtifact } from '../src/intents/artifacts.js';
import { createLogger } from '../src/logger.js';
import { onJobResult } from '../src/orchestrator/flow.js';
import type { OrchestratorDeps } from '../src/orchestrator/jobs.js';

interface RequirementSeed {
  readonly acId: string;
  readonly status: 'open' | 'met' | 'waived';
  readonly dodStatuses: readonly ('pending' | 'pass' | 'fail')[];
}

interface SeededSpec {
  readonly intent: IntentRow;
  readonly specId: string;
  readonly requirementIds: ReadonlyMap<string, string>;
  readonly dodRowIds: ReadonlyMap<string, readonly string[]>;
}

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

const requirementId = (seeded: SeededSpec, acId: string): string => {
  const id = seeded.requirementIds.get(acId);
  if (id === undefined) throw new Error(`requirement ${acId} is missing`);
  return id;
};

describe.skipIf(!hasDatabase)('acceptance', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({}, { now: () => new Date('2026-11-27T22:30:00.000Z') });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  const setup = async (): Promise<{
    owner: UserRow;
    project: ProjectRow;
    headers: { cookie: string; origin: string };
  }> => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const project = await seedProject(harness.db, owner.id, 'acme');
    const headers = authCookie(await seedSession(harness.db, owner.id));
    return { owner, project, headers };
  };

  const seedSpec = async (input: {
    projectId: string;
    ownerId: string;
    title: string;
    status: IntentStatus;
    requirements: readonly RequirementSeed[];
  }): Promise<SeededSpec> => {
    const intent = first(
      await harness.db
        .insert(intents)
        .values({
          projectId: input.projectId,
          title: input.title,
          statement: `${input.title} statement`,
          status: input.status,
          createdBy: input.ownerId,
        })
        .returning(),
      'intent',
    );
    const bodyMd = `# ${input.title}\n\n## Acceptance criteria\n`;
    const spec = first(
      await harness.db
        .insert(specs)
        .values({
          intentId: intent.id,
          version: 1,
          bodyMd,
          status: 'approved',
          sha256: sha256(bodyMd),
        })
        .returning(),
      'spec',
    );
    const requirementIds = new Map<string, string>();
    const dodRowIds = new Map<string, readonly string[]>();
    for (const requirement of input.requirements) {
      const row = first(
        await harness.db
          .insert(requirements)
          .values({
            specId: spec.id,
            acId: requirement.acId,
            text: `${requirement.acId} criterion`,
            kind: 'functional',
            status: requirement.status,
          })
          .returning(),
        `requirement ${requirement.acId}`,
      );
      requirementIds.set(requirement.acId, row.id);
      const dodRowsForRequirement = await harness.db
        .insert(dodRows)
        .values(
          requirement.dodStatuses.map((status, index) => ({
            requirementId: row.id,
            testRef: `apps/api/test/acceptance.test.ts::${requirement.acId}-${String(index)}`,
            probe: null,
            status,
          })),
        )
        .returning();
      dodRowIds.set(
        requirement.acId,
        dodRowsForRequirement.map((dodRow) => dodRow.id),
      );
    }
    return { intent, specId: spec.id, requirementIds, dodRowIds };
  };

  const orchestratorDeps = (): OrchestratorDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: harness.now,
    logger: createLogger('silent'),
  });

  const seedVerifyJob = async (intentId: string): Promise<{ jobId: string }> => {
    const stage = first(
      await harness.db
        .insert(stages)
        .values({ intentId, kind: 'verify', status: 'running', startedAt: harness.now() })
        .returning(),
      'verify stage',
    );
    const job = first(
      await harness.db
        .insert(jobs)
        .values({
          intentId,
          stageId: stage.id,
          runtime: 'test',
          status: 'running',
          attempt: 1,
          startedAt: harness.now(),
          payload: {
            kind: 'verify',
            prompt: 'verify the fixture',
            context: '',
            limits: { timeoutSeconds: 3600 },
            dependsOn: [],
            gateCriteria: [],
          },
        })
        .returning(),
      'verify job',
    );
    return { jobId: job.id };
  };

  const reloadJob = async (jobId: string) => first(await harness.db.select().from(jobs).where(eq(jobs.id, jobId)), 'job');
  const reloadDodRow = async (dodRowId: string) =>
    first(await harness.db.select().from(dodRows).where(eq(dodRows.id, dodRowId)), 'dod row');
  const reloadRequirement = async (requirementId: string) =>
    first(
      await harness.db.select().from(requirements).where(eq(requirements.id, requirementId)),
      'requirement',
    );

  const reloadIntent = async (intentId: string): Promise<IntentRow> =>
    first(await harness.db.select().from(intents).where(eq(intents.id, intentId)), 'intent');

  const addMember = async (project: ProjectRow, role: 'editor' | 'viewer'): Promise<UserRow> => {
    const user = await seedUser(harness.db, { name: role });
    await addWorkspaceMember(harness.db, project.workspaceId, user.id, role);
    return user;
  };

  const notificationsFor = async (intentId: string): Promise<readonly NotificationRow[]> =>
    harness.db
      .select()
      .from(notifications)
      .where(eq(notifications.intentId, intentId))
      .orderBy(notifications.userId);

  const rowsOfUser = (rows: readonly NotificationRow[], userId: string): readonly NotificationRow[] =>
    rows.filter((row) => row.userId === userId);

  const runVerify = async (intentId: string, report: Record<string, unknown>): Promise<void> => {
    const { jobId } = await seedVerifyJob(intentId);
    await onJobResult(orchestratorDeps(), await reloadJob(jobId), 'succeeded', report);
  };

  const seedPlan = async (intentId: string): Promise<void> => {
    const plan: Plan = {
      tasks: [
        {
          id: 'task-1',
          title: 'Build the feature',
          spec: 'Implement the acceptance flow.',
          paths: ['apps/api/src'],
          acceptance: ['AC-1'],
          dependsOn: [],
          reviewLens: 'code-reviewer',
        },
      ],
    };
    await writeArtifact(harness.db, { intentId, kind: 'plan', meta: { ...plan } });
  };

  it('applies the verify report to AC and DoD rows and exposes acceptance facts', async () => {
    const { owner, headers, project } = await setup();
    const current = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Acceptance target',
      status: 'verifying',
      requirements: [
        { acId: 'AC-1', status: 'open', dodStatuses: ['pending', 'pending'] },
        { acId: 'AC-2', status: 'met', dodStatuses: ['pass', 'pass'] },
        { acId: 'AC-3', status: 'waived', dodStatuses: ['pass'] },
        { acId: 'AC-4', status: 'open', dodStatuses: ['pending'] },
      ],
    });
    // A second intent's spec: its dodRowId is reported but must be ignored.
    const foreign = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Foreign target',
      status: 'draft',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    const foreignDodRowId = first(foreign.dodRowIds.get('AC-1') ?? [], 'foreign dod row');
    const unknownDodRowId = randomUUID();

    const { jobId } = await seedVerifyJob(current.intent.id);
    const job = await reloadJob(jobId);
    const ac1 = current.dodRowIds.get('AC-1') ?? [];
    const ac2 = current.dodRowIds.get('AC-2') ?? [];
    const ac3 = current.dodRowIds.get('AC-3') ?? [];
    const ac4 = current.dodRowIds.get('AC-4') ?? [];
    if (ac1.length !== 2 || ac2.length !== 2 || ac3.length !== 1 || ac4.length !== 1) {
      throw new Error('acceptance fixture: unexpected DoD row counts');
    }
    const report = {
      gates: [],
      claims: [],
      dodRows: [
        { dodRowId: ac1[0], status: 'pass' },
        { dodRowId: ac1[1], status: 'pass' },
        { dodRowId: ac2[0], status: 'pass' },
        { dodRowId: ac2[1], status: 'fail' },
        { dodRowId: ac3[0], status: 'pass' },
        { dodRowId: ac4[0], status: 'skipped' },
        { dodRowId: foreignDodRowId, status: 'pass' },
        { dodRowId: unknownDodRowId, status: 'pass' },
      ],
    };
    await onJobResult(orchestratorDeps(), job, 'succeeded', report);

    // The failed DoD row is the verdict: the verify job fails and sends the plan back to build.
    expect((await reloadJob(jobId)).status).toBe('failed');

    const acceptanceResponse = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${current.intent.id}/evidence`,
      headers,
    });
    expect(acceptanceResponse.statusCode).toBe(200);
    const acceptance = acceptanceResponse.json<Evidence>().acceptance;
    expect(acceptance).not.toBeNull();
    if (acceptance === null) throw new Error('acceptance block is absent');
    expect(acceptance.spec.version).toBe(1);
    expect(acceptance.met).toBe(1);
    expect(acceptance.total).toBe(4);
    expect(acceptance.requirements).toHaveLength(4);
    for (const requirement of acceptance.requirements) {
      expect(requirement.projectIds).toEqual([]);
      expect(requirement.projectKeys).toEqual([]);
    }

    const requirementStatusByAc = new Map(
      acceptance.requirements.map((requirement) => [requirement.acId, requirement.status]),
    );
    expect(requirementStatusByAc.get('AC-1')).toBe('met');
    expect(requirementStatusByAc.get('AC-2')).toBe('open');
    expect(requirementStatusByAc.get('AC-3')).toBe('waived');
    expect(requirementStatusByAc.get('AC-4')).toBe('open');

    const dodStatusesByAc = (acId: string): readonly string[] =>
      acceptance.dodRows
        .filter((dodRow) => dodRow.acId === acId)
        .map((dodRow) => dodRow.status)
        .sort();
    expect(dodStatusesByAc('AC-1')).toEqual(['pass', 'pass']);
    expect(dodStatusesByAc('AC-2')).toEqual(['fail', 'pass']);
    expect(dodStatusesByAc('AC-3')).toEqual(['pass']);
    expect(dodStatusesByAc('AC-4')).toEqual(['pending']);

    // The foreign row and the unknown id wrote nothing; the acceptance total is unchanged.
    expect((await reloadDodRow(foreignDodRowId)).status).toBe('pending');
    expect(acceptance.total).toBe(4);
    expect(acceptance.dodRows).toHaveLength(6);
  });

  it('resets acceptance rows on rework', async () => {
    const { owner, headers, project } = await setup();
    const current = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Rework target',
      status: 'awaiting_acceptance',
      requirements: [
        { acId: 'AC-1', status: 'open', dodStatuses: ['pending'] },
        { acId: 'AC-2', status: 'met', dodStatuses: ['pass'] },
        { acId: 'AC-3', status: 'waived', dodStatuses: ['pass'] },
      ],
    });
    const ac1Row = first(current.dodRowIds.get('AC-1') ?? [], 'AC-1 row');
    const ac2Row = first(current.dodRowIds.get('AC-2') ?? [], 'AC-2 row');
    const ac3Row = first(current.dodRowIds.get('AC-3') ?? [], 'AC-3 row');
    const ac1Requirement = requirementId(current, 'AC-1');
    const ac2Requirement = requirementId(current, 'AC-2');
    const ac3Requirement = requirementId(current, 'AC-3');

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${current.intent.id}/rework`,
      headers,
      payload: { reason: 'rework the acceptance', target: 'build' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<Intent>().status).toBe('building');

    expect((await reloadDodRow(ac1Row)).status).toBe('pending');
    expect((await reloadDodRow(ac2Row)).status).toBe('pending');
    expect((await reloadDodRow(ac3Row)).status).toBe('pass');

    expect((await reloadRequirement(ac1Requirement)).status).toBe('open');
    expect((await reloadRequirement(ac2Requirement)).status).toBe('open');
    expect((await reloadRequirement(ac3Requirement)).status).toBe('waived');
  });

  it('verify outcomes create acceptance and gate-failed notifications', async () => {
    const { owner, project } = await setup();
    const editor = await addMember(project, 'editor');
    const viewer = await addMember(project, 'viewer');

    const passing = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Alpha rollout',
      status: 'verifying',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    await runVerify(passing.intent.id, { gates: [], claims: [], dodRows: [] });

    expect((await reloadIntent(passing.intent.id)).status).toBe('awaiting_acceptance');
    const acceptanceRows = await notificationsFor(passing.intent.id);
    const ownerAcceptance = rowsOfUser(acceptanceRows, owner.id);
    expect(ownerAcceptance).toHaveLength(1);
    expect(ownerAcceptance[0]).toMatchObject({
      kind: 'acceptance',
      title: 'Alpha rollout',
      projectId: project.id,
      readAt: null,
      resolvedAt: null,
    });
    expect(rowsOfUser(acceptanceRows, editor.id)).toHaveLength(0);
    expect(rowsOfUser(acceptanceRows, viewer.id)).toHaveLength(0);

    const failing = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Alpha rollout',
      status: 'verifying',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    await seedPlan(failing.intent.id);
    await runVerify(failing.intent.id, {
      gates: [{ criterion: 'tests', status: 'fail', durationMs: 30, exitCode: 1 }],
      claims: [],
      dodRows: [],
    });

    expect((await reloadIntent(failing.intent.id)).status).toBe('building');
    const gateRows = await notificationsFor(failing.intent.id);
    expect(rowsOfUser(gateRows, owner.id)).toHaveLength(1);
    expect(rowsOfUser(gateRows, editor.id)).toHaveLength(1);
    expect(rowsOfUser(gateRows, viewer.id)).toHaveLength(0);
    expect(rowsOfUser(gateRows, owner.id)[0]).toMatchObject({
      kind: 'gate_failed',
      title: 'Alpha rollout',
      projectId: project.id,
      readAt: null,
      resolvedAt: null,
    });
  });

  it('accepting or reworking resolves the acceptance notification', async () => {
    const { owner, project, headers } = await setup();
    const editor = await addMember(project, 'editor');

    const awaiting = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Alpha rollout',
      status: 'verifying',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    await runVerify(awaiting.intent.id, { gates: [], claims: [], dodRows: [] });
    const gateRow = first(
      await harness.db
        .insert(notifications)
        .values({
          userId: editor.id,
          projectId: project.id,
          kind: 'gate_failed',
          sourceId: randomUUID(),
          title: 'Alpha rollout',
          intentId: awaiting.intent.id,
        })
        .returning(),
      'gate_failed fixture',
    );

    const accepted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(accepted.statusCode).toBe(200);

    const acceptanceRows = await notificationsFor(awaiting.intent.id);
    const resolvedAcceptance = rowsOfUser(acceptanceRows, owner.id);
    expect(resolvedAcceptance).toHaveLength(1);
    expect(resolvedAcceptance[0]?.resolvedAt).not.toBeNull();
    const gateAfter = rowsOfUser(acceptanceRows, editor.id);
    expect(gateAfter).toHaveLength(1);
    expect(gateAfter[0]?.id).toBe(gateRow.id);
    expect(gateAfter[0]?.resolvedAt).toBeNull();
    expect(gateAfter[0]?.readAt).toBeNull();

    const acceptedList = await harness.app.inject({
      method: 'GET',
      url: '/api/notifications',
      headers,
    });
    expect(acceptedList.statusCode).toBe(200);
    const acceptedBody = acceptedList.json<NotificationList>();
    expect(acceptedBody.unreadCount).toBe(0);
    expect(acceptedBody.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: resolvedAcceptance[0]?.id, status: 'resolved' }),
      ]),
    );

    const reworkedTarget = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Alpha rollout',
      status: 'verifying',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    await runVerify(reworkedTarget.intent.id, { gates: [], claims: [], dodRows: [] });
    await seedPlan(reworkedTarget.intent.id);

    const reworked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${reworkedTarget.intent.id}/rework`,
      headers,
      payload: { reason: 'Rework the acceptance', target: 'build' },
    });
    expect(reworked.statusCode).toBe(200);

    const reworkRows = rowsOfUser(await notificationsFor(reworkedTarget.intent.id), owner.id);
    expect(reworkRows).toHaveLength(1);
    expect(reworkRows[0]?.resolvedAt).not.toBeNull();
    const reworkedList = await harness.app.inject({
      method: 'GET',
      url: '/api/notifications',
      headers,
    });
    expect(reworkedList.statusCode).toBe(200);
    expect(reworkedList.json<NotificationList>().unreadCount).toBe(0);
  });

  it('accepts only when every project check passes and names the blocked project', async () => {
    const { owner, project, headers } = await setup();
    const workspace = await harness.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, project.workspaceId))
      .then((rows) => first(rows, 'workspace'));
    const web = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'web', 'Web');
    const beta = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'beta', 'Beta');
    const awaiting = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Project acceptance',
      status: 'awaiting_acceptance',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    await harness.db.update(intents).set({ workspaceId: workspace.id }).where(eq(intents.id, awaiting.intent.id));
    await harness.db.insert(intentProjects).values([
      { intentId: awaiting.intent.id, projectId: project.id, position: 0 },
      { intentId: awaiting.intent.id, projectId: web.id, position: 1 },
      { intentId: awaiting.intent.id, projectId: beta.id, position: 2 },
    ]);
    await writeArtifact(harness.db, {
      intentId: awaiting.intent.id,
      kind: 'plan',
      meta: {
        tasks: [
          { id: 'alpha-task', title: 'Alpha', spec: 'Serve alpha.', paths: ['apps/api/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', projectId: project.id },
          { id: 'web-task', title: 'Web', spec: 'Serve web.', paths: ['apps/web/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', projectId: web.id },
          { id: 'beta-task', title: 'Beta', spec: 'Serve beta.', paths: ['apps/api/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', projectId: beta.id },
        ],
      },
    });
    const verifyJob = async (taskId: string, status: 'pass' | 'fail'): Promise<{ id: string }> => {
      const row = first(
        await harness.db
          .insert(jobs)
          .values({
            intentId: awaiting.intent.id,
            runtime: 'test',
            status: 'succeeded',
            attempt: 1,
            startedAt: harness.now(),
            finishedAt: harness.now(),
            payload: { kind: 'verify', prompt: `verify ${taskId}`, context: '', limits: { timeoutSeconds: 3600 }, taskId, dependsOn: [], gateCriteria: ['tests'] },
            result: { report: { gates: [{ criterion: 'tests', status, durationMs: 5 }], claims: [], dodRows: [] } },
          })
          .returning(),
        `verify ${taskId}`,
      );
      return { id: row.id };
    };
    await verifyJob('alpha-task', 'pass');
    await verifyJob('beta-task', 'pass');
    const webJob = await verifyJob('web-task', 'fail');

    const expectedProjectIds = [project.id, web.id, beta.id];
    const expectedProjectKeys = ['acme', 'web', 'beta'];
    const specResponse = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${awaiting.intent.id}/spec`,
      headers,
    });
    expect(specResponse.statusCode).toBe(200);
    const specBody = specResponse.json<{
      requirements: readonly { acId: string; projectIds: readonly string[]; projectKeys: readonly string[] }[];
      dodRows: readonly { projectIds: readonly string[]; projectKeys: readonly string[] }[];
    }>();
    const specRequirements = specBody.requirements;
    expect(specRequirements.map((requirement) => requirement.acId)).toEqual(['AC-1']);
    expect(specRequirements[0]?.projectIds).toEqual(expectedProjectIds);
    expect(specRequirements[0]?.projectKeys).toEqual(expectedProjectKeys);
    expect(specBody.dodRows[0]?.projectIds).toEqual(expectedProjectIds);
    expect(specBody.dodRows[0]?.projectKeys).toEqual(expectedProjectKeys);

    const evidenceBeforeAccept = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${awaiting.intent.id}/evidence`,
      headers,
    });
    expect(evidenceBeforeAccept.statusCode).toBe(200);
    const evidencePack = evidenceBeforeAccept.json<Evidence>();
    const acceptanceRequirement = evidencePack.acceptance?.requirements[0];
    expect(acceptanceRequirement?.acId).toBe('AC-1');
    expect(acceptanceRequirement?.projectIds).toEqual(expectedProjectIds);
    expect(acceptanceRequirement?.projectKeys).toEqual(expectedProjectKeys);
    expect(evidencePack.acceptance?.dodRows[0]?.projectIds).toEqual(expectedProjectIds);
    expect(evidencePack.acceptance?.dodRows[0]?.projectKeys).toEqual(expectedProjectKeys);
    expect(evidencePack.gates).toHaveLength(3);
    const gateByProject = new Map(evidencePack.gates.map((gate) => [gate.projectKey, gate]));
    expect([...gateByProject.keys()].sort()).toEqual(['acme', 'beta', 'web']);
    expect(gateByProject.get('acme')?.status).toBe('pass');
    expect(gateByProject.get('beta')?.status).toBe('pass');
    expect(gateByProject.get('web')?.status).toBe('fail');
    expect([...gateByProject.values()].map((gate) => gate.projectId).sort()).toEqual(
      [...expectedProjectIds].sort(),
    );

    const blocked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(blocked.statusCode).toBe(409);
    const blockedBody = blocked.json<{ code: string; message: string; details: { projects: readonly unknown[] } }>();
    expect(blockedBody.code).toBe('CONFLICT');
    expect(blockedBody.message).toBe('Accept is blocked by a project check');
    expect(blockedBody.details.projects).toEqual([{ projectKey: 'web', state: 'failed', reason: 'verify_failed' }]);

    await harness.db
      .update(jobs)
      .set({ result: { report: { gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }], claims: [], dodRows: [] } } })
      .where(eq(jobs.id, webJob.id));

    const accepted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json<{ status: string }>().status).toBe('accepted');

    const evidence = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${awaiting.intent.id}/evidence`,
      headers,
    });
    expect(evidence.statusCode).toBe(200);
    const checks = evidence.json<Evidence>().acceptance?.projects ?? [];
    expect(checks.map((check) => ({ key: check.projectKey, state: check.state, reason: check.reason }))).toEqual([
      { key: 'acme', state: 'passed', reason: null },
      { key: 'web', state: 'passed', reason: null },
      { key: 'beta', state: 'passed', reason: null },
    ]);
  });

  it('blocks acceptance until every task verify report passes', async () => {
    const { owner, project, headers } = await setup();
    const awaiting = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Task verify',
      status: 'awaiting_acceptance',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pending'] }],
    });
    await seedPlan(awaiting.intent.id);
    const verifyJob = first(
      await harness.db
        .insert(jobs)
        .values({
          intentId: awaiting.intent.id,
          runtime: 'test',
          status: 'succeeded',
          attempt: 1,
          startedAt: harness.now(),
          finishedAt: harness.now(),
          payload: {
            kind: 'verify',
            prompt: 'verify the task',
            context: '',
            limits: { timeoutSeconds: 3600 },
            taskId: 'task-1',
            dependsOn: [],
            gateCriteria: ['tests'],
          },
          result: {
            report: {
              gates: [{ criterion: 'tests', status: 'fail', durationMs: 5 }],
              claims: [],
              dodRows: [],
            },
          },
        })
        .returning(),
      'task verify job',
    );

    const blocked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json<{ message: string }>().message).toContain('failed task verify');

    await harness.db
      .update(jobs)
      .set({
        result: {
          report: {
            gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }],
            claims: [],
            dodRows: [],
          },
        },
      })
      .where(eq(jobs.id, verifyJob.id));

    const accepted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(accepted.statusCode).toBe(200);
  });

  it('blocks acceptance when the intent verify fails even if every task verify passed', async () => {
    const { owner, project, headers } = await setup();
    const awaiting = await seedSpec({
      projectId: project.id,
      ownerId: owner.id,
      title: 'Intent verify precedence',
      status: 'awaiting_acceptance',
      requirements: [{ acId: 'AC-1', status: 'open', dodStatuses: ['pass'] }],
    });
    await seedPlan(awaiting.intent.id);
    first(
      await harness.db
        .insert(jobs)
        .values({
          intentId: awaiting.intent.id,
          runtime: 'test',
          status: 'succeeded',
          attempt: 1,
          startedAt: harness.now(),
          finishedAt: harness.now(),
          payload: {
            kind: 'verify',
            prompt: 'verify task-1',
            context: '',
            limits: { timeoutSeconds: 3600 },
            taskId: 'task-1',
            dependsOn: [],
            gateCriteria: ['tests'],
          },
          result: {
            report: {
              gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }],
              claims: [],
              dodRows: [],
            },
          },
        })
        .returning(),
      'task verify job',
    );
    const intentVerify = await seedVerifyJob(awaiting.intent.id);

    await harness.db
      .update(jobs)
      .set({
        status: 'failed',
        finishedAt: harness.now(),
        result: { gates: [{ criterion: 'tests', status: 'fail', durationMs: 5 }], claims: [], dodRows: [] },
      })
      .where(eq(jobs.id, intentVerify.jobId));
    const blocked = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json<{ message: string }>().message).toContain('intent verify');

    await harness.db
      .update(jobs)
      .set({
        status: 'succeeded',
        result: { gates: [{ criterion: 'tests', status: 'pass', durationMs: 5 }], claims: [], dodRows: [] },
      })
      .where(eq(jobs.id, intentVerify.jobId));
    const accepted = await harness.app.inject({
      method: 'POST',
      url: `/api/intents/${awaiting.intent.id}/accept`,
      headers,
    });
    expect(accepted.statusCode).toBe(200);
  });
});
