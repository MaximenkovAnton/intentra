import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { JobPayloadSchema, type Plan } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedProjectInWorkspace,
  seedSession,
  seedUser,
  seedWorkspace,
  sha256,
  type Harness,
} from './harness.js';
import {
  intentProjects,
  intents,
  jobs,
  requirements,
  specs,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { submitPlan, type IntentDeps } from '../src/intents/service.js';

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

describe.skipIf(!hasDatabase)('project-bound plans', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
  });

  const setup = async (): Promise<{
    owner: UserRow;
    alpha: ProjectRow;
    web: ProjectRow;
    infra: ProjectRow;
    headers: { cookie: string; origin: string };
  }> => {
    const owner = await seedUser(harness.db, { name: 'Owner' });
    const workspace = await seedWorkspace(harness.db, 'acme', 'Acme');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    const alpha = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'alpha', 'Alpha');
    const web = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'web', 'Web');
    const infra = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'infra', 'Infra');
    const headers = authCookie(await seedSession(harness.db, owner.id));
    return { owner, alpha, web, infra, headers };
  };

  const seedScope = async (
    owner: UserRow,
    projects: readonly ProjectRow[],
  ): Promise<string> => {
    const intent = first(
      await harness.db
        .insert(intents)
        .values({
          workspaceId: projects[0]?.workspaceId ?? null,
          projectId: projects[0]?.id ?? null,
          title: 'Three-project plan',
          statement: 'Plan work for three projects',
          status: 'specified',
          createdBy: owner.id,
        })
        .returning(),
      'intent',
    );
    await harness.db.insert(intentProjects).values(
      projects.map((project, position) => ({ intentId: intent.id, projectId: project.id, position })),
    );
    const bodyMd = '# Three-project plan\n';
    const spec = first(
      await harness.db
        .insert(specs)
        .values({ intentId: intent.id, version: 1, bodyMd, status: 'approved', sha256: sha256(bodyMd) })
        .returning(),
      'spec',
    );
    await harness.db.insert(requirements).values({
      specId: spec.id,
      acId: 'AC-1',
      text: 'The plan groups by project',
      kind: 'functional',
      status: 'open',
    });
    return intent.id;
  };

  const planFor = (alpha: ProjectRow, web: ProjectRow, infra: ProjectRow): Plan => ({
    tasks: [
      { id: 'api', title: 'Serve the API', spec: 'Serve alpha.', paths: ['apps/api/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', projectId: alpha.id },
      { id: 'web', title: 'Serve the web', spec: 'Serve web.', paths: ['apps/web/src'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', projectId: web.id },
      { id: 'infra', title: 'Serve infra', spec: 'Serve infra.', paths: ['infra/compose'], acceptance: ['AC-1'], dependsOn: [], reviewLens: 'code-reviewer', projectId: infra.id },
    ],
  });

  it('stores and serves a three-project plan grouped by project', async () => {
    const { owner, alpha, web, infra, headers } = await setup();
    const intentId = await seedScope(owner, [alpha, web, infra]);
    const plan: Plan = planFor(alpha, web, infra);
    const deps: IntentDeps = {
      db: harness.db,
      events: harness.events,
      memory: harness.memory,
      now: harness.now,
    };
    const intent = first(
      await harness.db.select().from(intents).where(eq(intents.id, intentId)),
      'intent',
    );
    const submitted = await submitPlan(deps, { kind: 'system', id: 'test' }, intent, plan);
    expect(submitted.findings).toEqual([]);

    const response = await harness.app.inject({
      method: 'GET',
      url: `/api/intents/${intentId}/plan`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const served = response.json<Plan>();
    expect(served.tasks.map((task) => ({ id: task.id, projectId: task.projectId }))).toEqual([
      { id: 'api', projectId: alpha.id },
      { id: 'web', projectId: web.id },
      { id: 'infra', projectId: infra.id },
    ]);
  });

  it('copies each task project into the job the build stage creates', async () => {
    const { owner, alpha, web, infra } = await setup();
    const intentId = await seedScope(owner, [alpha, web, infra]);
    const deps: IntentDeps = {
      db: harness.db,
      events: harness.events,
      memory: harness.memory,
      now: harness.now,
    };
    const intent = first(
      await harness.db.select().from(intents).where(eq(intents.id, intentId)),
      'intent',
    );
    const submitted = await submitPlan(deps, { kind: 'system', id: 'test' }, intent, planFor(alpha, web, infra));
    expect(submitted.findings).toEqual([]);

    await harness.app.orchestrator.startBuild(
      first(await harness.db.select().from(intents).where(eq(intents.id, intentId)), 'intent'),
    );

    const rows = await harness.db
      .select({ payload: jobs.payload })
      .from(jobs)
      .where(eq(jobs.intentId, intentId));
    expect(rows).toHaveLength(3);
    expect(
      rows.map((row) => {
        const payload = JobPayloadSchema.parse(row.payload);
        return { taskId: payload.taskId, projectId: payload.projectId };
      }),
    ).toEqual(
      expect.arrayContaining([
        { taskId: 'api', projectId: alpha.id },
        { taskId: 'web', projectId: web.id },
        { taskId: 'infra', projectId: infra.id },
      ]),
    );
  });
});
