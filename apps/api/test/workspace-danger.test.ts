import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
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
  type Harness,
} from './harness.js';
import {
  auditLog,
  decisions,
  intents,
  jobs,
  memoryClaims,
  notifications,
  outbox,
  projectRunners,
  projects,
  runnerRegistrationTokens,
  runners,
  stages,
  users,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
} from '../src/db/schema.js';

const CLAIM_PROBE = { type: 'test' as const, spec: 'test/workspace-danger.test.ts' };

describe.skipIf(!hasDatabase)('workspace leave and delete API', () => {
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
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const session = async (userId: string) =>
    authCookie(await seedSession(harness.db, userId));

  const seedBindings = async (workspaceId: string, ownerId: string, runnerOwnerId: string) => {
    const project = await seedProjectInWorkspace(harness.db, workspaceId, ownerId, 'alpha', 'Alpha');
    const [runner] = await harness.db
      .insert(runners)
      .values({
        name: 'alpha-runner',
        ownerUserId: runnerOwnerId,
        tokenHash: 'token-alpha-runner',
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
        status: 'online',
        lastSeenAt: new Date(),
      })
      .returning();
    if (runner === undefined) throw new Error('runner insert returned no row');
    await harness.db.insert(projectRunners).values({ projectId: project.id, runnerId: runner.id });
    return { project, runner };
  };

  it('lets a member leave, removes runner bindings and clears the active references', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com' });
    const editor = await seedUser(harness.db, { email: 'editor@example.com' });
    const workspace = await seedWorkspace(harness.db, 'platform', 'Platform');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, editor.id, 'editor');
    const { project, runner } = await seedBindings(workspace.id, owner.id, editor.id);
    await harness.db
      .update(users)
      .set({ activeWorkspaceId: workspace.id, activeProjectId: project.id })
      .where(eq(users.id, editor.id));

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/platform/leave',
      headers: await session(editor.id),
    });
    expect(response.statusCode).toBe(204);

    const memberships = await harness.db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspace.id),
          eq(workspaceMembers.userId, editor.id),
        ),
      );
    expect(memberships).toHaveLength(0);
    expect(
      await harness.db.select().from(projectRunners).where(eq(projectRunners.projectId, project.id)),
    ).toHaveLength(0);
    expect(
      await harness.db.select().from(runners).where(eq(runners.id, runner.id)),
    ).toHaveLength(1);
    const [stored] = await harness.db
      .select({ activeWorkspaceId: users.activeWorkspaceId, activeProjectId: users.activeProjectId })
      .from(users)
      .where(eq(users.id, editor.id));
    expect(stored).toEqual({ activeWorkspaceId: null, activeProjectId: null });

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'workspace.leave'));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorId: editor.id, target: 'platform' });

    const context = await harness.app.inject({
      method: 'GET',
      url: '/api/me/context',
      headers: await session(editor.id),
    });
    expect(context.json<{ workspaces: unknown[]; projects: unknown[]; activeWorkspace: unknown }>())
      .toMatchObject({ workspaces: [], projects: [], activeWorkspace: null });
  });

  it('blocks leaving as the last owner with a 409 and writes no audit entry', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com' });
    const workspace = await seedWorkspace(harness.db, 'platform', 'Platform');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await harness.db
      .update(users)
      .set({ activeWorkspaceId: workspace.id })
      .where(eq(users.id, owner.id));

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/platform/leave',
      headers: await session(owner.id),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'CONFLICT' });
    expect(response.json<{ message: string }>().message).toMatch(/last owner/i);
    expect(
      await harness.db
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, workspace.id)),
    ).toHaveLength(1);
    expect(
      await harness.db.select().from(auditLog).where(eq(auditLog.action, 'workspace.leave')),
    ).toHaveLength(0);
  });

  it('lets an owner leave when another owner remains', async () => {
    const first = await seedUser(harness.db, { email: 'first@example.com' });
    const second = await seedUser(harness.db, { email: 'second@example.com' });
    const workspace = await seedWorkspace(harness.db, 'platform', 'Platform');
    await addWorkspaceMember(harness.db, workspace.id, first.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, second.id, 'owner');

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/workspaces/platform/leave',
      headers: await session(first.id),
    });
    expect(response.statusCode).toBe(204);
    const remaining = await harness.db
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, workspace.id));
    expect(remaining.map((row) => row.userId)).toEqual([second.id]);
    expect(
      await harness.db.select().from(auditLog).where(eq(auditLog.action, 'workspace.leave')),
    ).toHaveLength(1);
  });

  it('deletes the workspace and all owned rows, keeps runners, and leaves other workspaces intact', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com' });
    const editor = await seedUser(harness.db, { email: 'editor@example.com' });
    const outsider = await seedUser(harness.db, { email: 'outsider@example.com' });
    const workspace = await seedWorkspace(harness.db, 'platform', 'Platform');
    const other = await seedWorkspace(harness.db, 'other', 'Other');
    const otherProject = await seedProjectInWorkspace(harness.db, other.id, outsider.id, 'beta', 'Beta');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    await addWorkspaceMember(harness.db, workspace.id, editor.id, 'editor');
    await addWorkspaceMember(harness.db, other.id, outsider.id, 'owner');
    const { project, runner } = await seedBindings(workspace.id, owner.id, editor.id);

    await harness.db
      .update(users)
      .set({ activeWorkspaceId: workspace.id, activeProjectId: project.id })
      .where(eq(users.id, owner.id));
    await harness.db
      .update(users)
      .set({ activeWorkspaceId: workspace.id, activeProjectId: project.id })
      .where(eq(users.id, editor.id));

    const [invitation] = await harness.db
      .insert(workspaceInvitations)
      .values({
        workspaceId: workspace.id,
        email: 'invitee@example.com',
        role: 'viewer',
        tokenHash: 'invitation-token',
        invitedBy: owner.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    if (invitation === undefined) throw new Error('invitation insert returned no row');

    const [registrationToken] = await harness.db
      .insert(runnerRegistrationTokens)
      .values({
        projectId: project.id,
        createdBy: owner.id,
        tokenHash: 'registration-token',
        expiresAt: new Date(Date.now() + 900_000),
      })
      .returning();
    if (registrationToken === undefined) throw new Error('registration token insert returned no row');

    const [intent] = await harness.db
      .insert(intents)
      .values({
        workspaceId: workspace.id,
        projectId: project.id,
        title: 'Delete me',
        statement: 'Exercise the workspace delete cascade',
        status: 'building',
        createdBy: owner.id,
      })
      .returning();
    if (intent === undefined) throw new Error('intent insert returned no row');
    const [stage] = await harness.db
      .insert(stages)
      .values({ intentId: intent.id, kind: 'build', status: 'running' })
      .returning();
    if (stage === undefined) throw new Error('stage insert returned no row');
    const [job] = await harness.db
      .insert(jobs)
      .values({
        intentId: intent.id,
        stageId: stage.id,
        runnerId: runner.id,
        runtime: 'test',
        status: 'running',
        payload: { kind: 'build' },
      })
      .returning();
    if (job === undefined) throw new Error('job insert returned no row');

    await harness.db.insert(memoryClaims).values({
      id: randomUUID(),
      projectId: project.id,
      intentId: intent.id,
      key: 'claim-alpha',
      statement: 'The alpha project is removable',
      probe: CLAIM_PROBE,
      expected: 'the probe passes',
      status: 'fresh',
      verifiedBy: 'runner-1',
      verifiedAt: new Date(),
      commit: 'commit-a',
      blobSha: 'sha-a',
    });
    await harness.db.insert(decisions).values({
      workspaceId: workspace.id,
      projectId: project.id,
      intentId: intent.id,
      question: 'Delete the workspace?',
      answer: 'Yes',
      authorKind: 'human',
      authorId: owner.id,
    });
    await harness.db.insert(notifications).values([
      {
        userId: owner.id,
        projectId: project.id,
        kind: 'acceptance',
        sourceId: intent.id,
        title: 'Acceptance',
        intentId: intent.id,
      },
      {
        userId: editor.id,
        projectId: null,
        kind: 'runner_offline',
        sourceId: job.id,
        title: 'Runner offline',
        runnerId: runner.id,
      },
    ]);
    const pointId = randomUUID();
    await harness.db.insert(outbox).values([
      {
        kind: 'graph.node',
        payload: {
          type: 'graph.node',
          node: { kind: 'claim', projectId: project.id, key: 'claim-alpha', props: {} },
        },
      },
      {
        kind: 'qdrant.point',
        payload: {
          type: 'qdrant.point',
          point: {
            id: pointId,
            projectId: project.id,
            nodeId: pointId,
            kind: 'claim',
            status: 'fresh',
            text: 'Delete the alpha vector',
            createdAt: new Date().toISOString(),
          },
        },
      },
      {
        kind: 'graph.edge',
        payload: {
          type: 'graph.edge',
          edge: {
            from: randomUUID(),
            to: randomUUID(),
            relation: 'ON',
            projectId: project.id,
          },
        },
      },
      {
        kind: 'graph.edge',
        payload: {
          type: 'graph.edge',
          edge: {
            from: randomUUID(),
            to: randomUUID(),
            relation: 'ON',
            projectId: otherProject.id,
          },
        },
      },
    ]);

    const memoryCleanup = vi.spyOn(
      harness.memory as { deleteProjects: (projectIds: readonly string[]) => Promise<void> },
      'deleteProjects',
    ).mockImplementation(async (projectIds) => {
      expect(projectIds).toEqual([project.id]);
      expect(
        await harness.db.select().from(workspaces).where(eq(workspaces.id, workspace.id)),
      ).toHaveLength(0);
    });

    const nonOwner = await harness.app.inject({
      method: 'DELETE',
      url: '/api/workspaces/platform',
      headers: await session(editor.id),
    });
    expect(nonOwner.statusCode).toBe(403);
    expect(
      await harness.db.select().from(workspaces).where(eq(workspaces.id, workspace.id)),
    ).toHaveLength(1);

    const response = await harness.app.inject({
      method: 'DELETE',
      url: '/api/workspaces/platform',
      headers: await session(owner.id),
    });
    expect(response.statusCode).toBe(204);

    expect(await harness.db.select().from(workspaces).where(eq(workspaces.id, workspace.id))).toHaveLength(0);
    expect(await harness.db.select().from(projects).where(eq(projects.id, project.id))).toHaveLength(0);
    expect(await harness.db.select().from(intents).where(eq(intents.id, intent.id))).toHaveLength(0);
    expect(await harness.db.select().from(jobs).where(eq(jobs.id, job.id))).toHaveLength(0);
    expect(await harness.db.select().from(stages).where(eq(stages.id, stage.id))).toHaveLength(0);
    expect(
      await harness.db.select().from(memoryClaims).where(eq(memoryClaims.projectId, project.id)),
    ).toHaveLength(0);
    expect(
      await harness.db.select().from(decisions).where(eq(decisions.workspaceId, workspace.id)),
    ).toHaveLength(0);
    expect(
      await harness.db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspace.id)),
    ).toHaveLength(0);
    expect(
      await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.workspaceId, workspace.id)),
    ).toHaveLength(0);
    expect(
      await harness.db.select().from(projectRunners).where(eq(projectRunners.projectId, project.id)),
    ).toHaveLength(0);
    expect(
      await harness.db
        .select()
        .from(runnerRegistrationTokens)
        .where(eq(runnerRegistrationTokens.projectId, project.id)),
    ).toHaveLength(0);
    expect(await harness.db.select().from(notifications)).toHaveLength(0);
    const remainingOutbox = await harness.db.select().from(outbox);
    expect(remainingOutbox).toHaveLength(1);
    expect(remainingOutbox[0]?.payload).toMatchObject({
      type: 'graph.edge',
      edge: { projectId: otherProject.id },
    });
    expect(memoryCleanup).toHaveBeenCalledTimes(1);
    expect(memoryCleanup).toHaveBeenCalledWith([project.id]);
    expect(
      await harness.db.select().from(runners).where(eq(runners.id, runner.id)),
    ).toHaveLength(1);
    expect(
      await harness.db.select().from(projects).where(eq(projects.id, otherProject.id)),
    ).toHaveLength(1);

    const [ownerRow] = await harness.db
      .select({ activeWorkspaceId: users.activeWorkspaceId, activeProjectId: users.activeProjectId })
      .from(users)
      .where(eq(users.id, owner.id));
    expect(ownerRow).toEqual({ activeWorkspaceId: null, activeProjectId: null });
    const [editorRow] = await harness.db
      .select({ activeWorkspaceId: users.activeWorkspaceId, activeProjectId: users.activeProjectId })
      .from(users)
      .where(eq(users.id, editor.id));
    expect(editorRow).toEqual({ activeWorkspaceId: null, activeProjectId: null });

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'workspace.delete'));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorId: owner.id,
      target: 'platform',
      meta: { projects: 1, intents: 1 },
    });

    const context = await harness.app.inject({
      method: 'GET',
      url: '/api/me/context',
      headers: await session(owner.id),
    });
    expect(
      context.json<{
        activeWorkspace: { key: string } | null;
        activeProject: { key: string } | null;
        projects: { key: string }[];
      }>(),
    ).toMatchObject({
      activeWorkspace: null,
      activeProject: null,
      projects: [],
    });
  });

  it('returns 204 when external memory cleanup fails after the commit', async () => {
    const owner = await seedUser(harness.db, { email: 'owner@example.com' });
    const workspace = await seedWorkspace(harness.db, 'platform', 'Platform');
    await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
    const project = await seedProjectInWorkspace(harness.db, workspace.id, owner.id, 'alpha', 'Alpha');
    const cleanup = vi
      .spyOn(
        harness.memory as { deleteProjects: (projectIds: readonly string[]) => Promise<void> },
        'deleteProjects',
      )
      .mockRejectedValue(new Error('memory offline'));

    const response = await harness.app.inject({
      method: 'DELETE',
      url: '/api/workspaces/platform',
      headers: await session(owner.id),
    });
    expect(response.statusCode).toBe(204);
    expect(cleanup).toHaveBeenCalledWith([project.id]);
    expect(
      await harness.db.select().from(workspaces).where(eq(workspaces.id, workspace.id)),
    ).toHaveLength(0);
  });
});
