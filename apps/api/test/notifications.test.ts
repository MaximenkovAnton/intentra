import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type {
  CreateEscalationInput,
  NotificationItem,
  NotificationList,
  NotificationReadAck,
  NotificationReadAll,
  NotificationUnreadCount,
} from '@intentra/contracts';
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
import { captureQueries } from './query-count.js';
import {
  escalations,
  intents,
  jobs,
  notificationPreferences,
  notifications,
  projects,
  workspaceMembers,
  type IntentRow,
  type NotificationRow,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import { answerEscalation, escalate as createEscalation, expireDueEscalations } from '../src/intents/service.js';
import type { Actor, IntentDeps } from '../src/intents/service.js';
import {
  cleanupNotifications,
  notifyEscalationCreated,
} from '../src/notifications/service.js';

const CLOCK = new Date('2026-11-28T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1_000;
const daysBefore = (days: number): Date => new Date(CLOCK.getTime() - days * DAY);

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

interface Fixture {
  readonly owner: UserRow;
  readonly editor: UserRow;
  readonly viewer: UserRow;
  readonly stranger: UserRow;
  readonly project: ProjectRow;
  readonly intent: IntentRow;
}

async function seedAlpha(db: Harness['db']): Promise<Fixture> {
  const owner = await seedUser(db, { name: 'Owner' });
  const editor = await seedUser(db, { name: 'Editor' });
  const viewer = await seedUser(db, { name: 'Viewer' });
  const stranger = await seedUser(db, { name: 'Stranger' });
  const workspace = await seedWorkspace(db, 'alpha', 'Alpha');
  const project = first(
    await db
      .insert(projects)
      .values({ key: 'alpha', name: 'Alpha', createdBy: owner.id, workspaceId: workspace.id })
      .returning(),
    'alpha project',
  );
  await addWorkspaceMember(db, workspace.id, owner.id, 'owner');
  await addWorkspaceMember(db, workspace.id, editor.id, 'editor');
  await addWorkspaceMember(db, workspace.id, viewer.id, 'viewer');
  const intent = first(
    await db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Alpha rollout',
        statement: 'Ship the alpha rollout.',
        status: 'building',
        createdBy: owner.id,
      })
      .returning(),
    'alpha intent',
  );
  return { owner, editor, viewer, stranger, project, intent };
}

const escalationCard = (question: string): CreateEscalationInput => ({
  stage: 'build',
  question,
  context: 'Two paths are valid.',
  trigger: 'E2',
  options: [
    { id: 'a', label: 'Path A' },
    { id: 'b', label: 'Path B' },
  ],
  recommendation: 'a',
  defaultOption: 'a',
});

interface NotificationSeed {
  readonly userId: string;
  readonly projectId: string | null;
  readonly kind?: NotificationItem['kind'];
  readonly sourceId?: string;
  readonly episodeKey?: string;
  readonly title?: string;
  readonly intentId?: string | null;
  readonly runnerId?: string | null;
  readonly readAt?: Date | null;
  readonly resolvedAt?: Date | null;
  readonly createdAt?: Date;
}

async function seedNotification(db: Harness['db'], seed: NotificationSeed): Promise<NotificationRow> {
  return first(
    await db
      .insert(notifications)
      .values({
        userId: seed.userId,
        projectId: seed.projectId,
        kind: seed.kind ?? 'escalation',
        sourceId: seed.sourceId ?? randomUUID(),
        episodeKey: seed.episodeKey ?? '',
        title: seed.title ?? 'Alpha rollout',
        intentId: seed.intentId === undefined ? null : seed.intentId,
        runnerId: seed.runnerId ?? null,
        readAt: seed.readAt ?? null,
        resolvedAt: seed.resolvedAt ?? null,
        createdAt: seed.createdAt ?? CLOCK,
      })
      .returning(),
    'notification',
  );
}

describe.skipIf(!hasDatabase)('notifications', () => {
  let harness: Harness;
  let clock: Date;

  beforeAll(async () => {
    clock = CLOCK;
    harness = await createHarness({}, { now: () => clock });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    clock = CLOCK;
    await resetDatabase(harness.db);
  });

  const sessionHeaders = async (user: UserRow): Promise<{ cookie: string; origin: string }> =>
    authCookie(await seedSession(harness.db, user.id));

  const get = async (user: UserRow, url: string) =>
    harness.app.inject({ method: 'GET', url, headers: await sessionHeaders(user) });

  const notificationsOf = async (user: UserRow): Promise<NotificationItem[]> =>
    (await get(user, '/api/notifications')).json<NotificationList>().items;

  const unreadCountOf = async (user: UserRow): Promise<number> =>
    (await get(user, '/api/notifications/unread-count')).json<NotificationUnreadCount>().count;

  const intentDeps = (): IntentDeps => ({
    db: harness.db,
    events: harness.events,
    memory: harness.memory,
    now: () => clock,
  });

  const actor = (id: string): Actor => ({ kind: 'user', id });

  let questionSeq = 0;
  const escalate = async (
    intent: IntentRow,
    actorUserId: string,
    question = `Which runtime executes the agent jobs? ${(questionSeq += 1)}`,
  ): Promise<string> => {
    const escalation = await createEscalation(
      intentDeps(),
      actor(actorUserId),
      intent,
      escalationCard(question),
    );
    return escalation.id;
  };

  it('escalation reaches owners and editors, never viewers, idempotently', async () => {
    const fixture = await seedAlpha(harness.db);
    const escalationId = await escalate(fixture.intent, fixture.stranger.id);

    const ownerRows = await notificationsOf(fixture.owner);
    expect(ownerRows).toHaveLength(1);
    expect(ownerRows[0]).toMatchObject({
      kind: 'escalation',
      status: 'unread',
      title: 'Alpha rollout',
      project: { key: 'alpha' },
    });
    expect(await unreadCountOf(fixture.owner)).toBe(1);

    const editorRows = await notificationsOf(fixture.editor);
    expect(editorRows).toHaveLength(1);
    expect(editorRows[0]?.kind).toBe('escalation');

    expect(await notificationsOf(fixture.viewer)).toHaveLength(0);

    await notifyEscalationCreated(harness, {
      escalationId,
      intentId: fixture.intent.id,
      projectId: fixture.project.id,
      title: fixture.intent.title,
      actorUserId: fixture.stranger.id,
    });
    expect(await notificationsOf(fixture.owner)).toHaveLength(1);
    expect(await notificationsOf(fixture.editor)).toHaveLength(1);
    expect(await unreadCountOf(fixture.owner)).toBe(1);
  });

  it('preferences suppress a kind and the actor is never notified', async () => {
    const fixture = await seedAlpha(harness.db);
    await harness.db.insert(notificationPreferences).values({
      userId: fixture.owner.id,
      kind: 'escalation',
      inAppEnabled: false,
    });

    await escalate(fixture.intent, fixture.stranger.id);
    await escalate(fixture.intent, fixture.stranger.id);

    expect(await notificationsOf(fixture.owner)).toHaveLength(0);
    expect(await notificationsOf(fixture.editor)).toHaveLength(2);

    const secondIntent = first(
      await harness.db
        .insert(intents)
        .values({
          projectId: fixture.project.id,
          title: 'Beta rollout',
          statement: 'Ship the beta rollout.',
          status: 'building',
          createdBy: fixture.owner.id,
        })
        .returning(),
      'second intent',
    );
    await harness.db
      .update(notificationPreferences)
      .set({ inAppEnabled: true })
      .where(
        and(
          eq(notificationPreferences.userId, fixture.owner.id),
          eq(notificationPreferences.kind, 'escalation'),
        ),
      );
    await escalate(secondIntent, fixture.owner.id);
    expect(await notificationsOf(fixture.owner)).toHaveLength(0);
    expect(await notificationsOf(fixture.editor)).toHaveLength(3);
  });

  it('inbox survives an API restart with its read state', async () => {
    const fixture = await seedAlpha(harness.db);
    await escalate(fixture.intent, fixture.stranger.id);
    const [created] = await notificationsOf(fixture.owner);
    expect(created).toBeDefined();
    const response = await harness.app.inject({
      method: 'PATCH',
      url: `/api/notifications/${created?.id ?? ''}/read`,
      headers: await sessionHeaders(fixture.owner),
    });
    expect(response.statusCode).toBe(200);
    const ack = response.json<NotificationReadAck>();
    expect(ack.readAt).not.toBeNull();
    expect(await unreadCountOf(fixture.owner)).toBe(0);

    await harness.close();
    harness = await createHarness({}, { now: () => clock });

    const afterRestart = await get(fixture.owner, '/api/notifications');
    const list = afterRestart.json<NotificationList>();
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.id).toBe(created?.id);
    expect(list.items[0]?.status).toBe('read');
    expect(list.items[0]?.readAt).not.toBeNull();
    expect(list.unreadCount).toBe(0);
  });

  it('answering or expiring an escalation resolves its rows', async () => {
    const fixture = await seedAlpha(harness.db);
    const answeredId = await escalate(fixture.intent, fixture.stranger.id);
    const expiredId = await escalate(fixture.intent, fixture.stranger.id);
    expect(await unreadCountOf(fixture.owner)).toBe(2);

    await answerEscalation(intentDeps(), actor(fixture.owner.id), fixture.intent, {
      escalationId: answeredId,
      optionId: 'a',
    });
    const afterAnswer = await notificationsOf(fixture.owner);
    const answered = afterAnswer.find((row) => row.status === 'resolved');
    expect(answered?.resolvedAt).not.toBeNull();
    expect(await unreadCountOf(fixture.owner)).toBe(1);
    expect(afterAnswer).toHaveLength(2);

    await harness.db
      .update(escalations)
      .set({ createdAt: new Date(clock.getTime() - 31 * 60 * 1000) })
      .where(eq(escalations.id, expiredId));
    const expired = await expireDueEscalations(intentDeps(), actor(fixture.stranger.id), fixture.intent);
    expect(expired.map((row) => row.id)).toEqual([expiredId]);
    const resolved = await notificationsOf(fixture.owner);
    expect(resolved.every((row) => row.status === 'resolved')).toBe(true);
    expect(resolved.every((row) => row.resolvedAt !== null)).toBe(true);
    expect(await unreadCountOf(fixture.owner)).toBe(0);
    expect((await get(fixture.owner, '/api/notifications?unread=true')).json<NotificationList>().items).toHaveLength(
      0,
    );
    // Only the recipient rows of those escalations changed; the editor sees the same two.
    const editorRows = await notificationsOf(fixture.editor);
    expect(editorRows.filter((row) => row.status === 'resolved')).toHaveLength(2);
  });

  it('orders, filters and windows the inbox with a cursor, unread count and bell order', async () => {
    const fixture = await seedAlpha(harness.db);
    const n1 = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'n1',
      createdAt: daysBefore(3),
    });
    const n2 = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'n2',
      readAt: daysBefore(2),
      createdAt: daysBefore(2),
    });
    const n3 = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'n3',
      createdAt: daysBefore(1),
    });
    const outside = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'outside',
      createdAt: new Date('2026-08-29T00:00:00.000Z'),
    });

    const pageOne = (await get(fixture.owner, '/api/notifications?limit=2')).json<NotificationList>();
    expect(pageOne.items.map((item) => item.id)).toEqual([n3.id, n2.id]);
    expect(pageOne.nextCursor).not.toBeNull();
    expect(pageOne.unreadCount).toBe(2);
    const pageTwo = (
      await get(fixture.owner, `/api/notifications?limit=2&cursor=${encodeURIComponent(pageOne.nextCursor ?? '')}`)
    ).json<NotificationList>();
    expect(pageTwo.items.map((item) => item.id)).toEqual([n1.id]);
    expect(pageTwo.nextCursor).toBeNull();

    const unread = (await get(fixture.owner, '/api/notifications?unread=true')).json<NotificationList>();
    expect(unread.items.map((item) => item.id)).toEqual([n3.id, n1.id]);

    expect((await get(fixture.owner, '/api/notifications?limit=51')).statusCode).toBe(400);

    const bell = (
      await get(fixture.owner, '/api/notifications?sort=unread_first&limit=5')
    ).json<NotificationList>();
    expect(bell.items.map((item) => item.id)).toEqual([n3.id, n1.id, n2.id]);
    expect(bell.nextCursor).toBeNull();
    expect(bell.unreadCount).toBe(2);

    expect(
      (
        await get(
          fixture.owner,
          `/api/notifications?sort=unread_first&cursor=${encodeURIComponent(pageOne.nextCursor ?? '')}`,
        )
      ).statusCode,
    ).toBe(400);

    const stored = await harness.db.select().from(notifications);
    expect(stored.map((row) => row.id)).toContain(outside.id);
    expect(pageOne.items.map((item) => item.id)).not.toContain(outside.id);
    expect(pageOne.unreadCount).toBe(2);
  });

  it('marks one and all read idempotently and rejects anonymous callers', async () => {
    const fixture = await seedAlpha(harness.db);
    const firstRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'first',
    });
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'second',
    });
    const headers = await sessionHeaders(fixture.owner);

    const firstPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/notifications/${firstRow.id}/read`,
      headers,
    });
    expect(firstPatch.statusCode).toBe(200);
    const firstAck = firstPatch.json<NotificationReadAck>();
    expect(firstAck.status).toBe('read');
    expect(firstAck.readAt).not.toBeNull();
    expect(firstAck.unreadCount).toBe(1);

    const secondPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/notifications/${firstRow.id}/read`,
      headers,
    });
    expect(secondPatch.statusCode).toBe(200);
    expect(secondPatch.json<NotificationReadAck>().readAt).toBe(firstAck.readAt);

    const firstReadAll = await harness.app.inject({ method: 'POST', url: '/api/notifications/read-all', headers });
    expect(firstReadAll.statusCode).toBe(200);
    expect(firstReadAll.json<NotificationReadAll>()).toMatchObject({ updated: 1, unreadCount: 0 });

    const secondReadAll = await harness.app.inject({ method: 'POST', url: '/api/notifications/read-all', headers });
    expect(secondReadAll.statusCode).toBe(200);
    expect(secondReadAll.json<NotificationReadAll>()).toMatchObject({ updated: 0, unreadCount: 0 });

    const anonymous = await Promise.all([
      harness.app.inject({ method: 'GET', url: '/api/notifications' }),
      harness.app.inject({ method: 'GET', url: '/api/notifications/unread-count' }),
      harness.app.inject({ method: 'PATCH', url: `/api/notifications/${firstRow.id}/read` }),
      harness.app.inject({ method: 'POST', url: '/api/notifications/read-all' }),
    ]);
    for (const response of anonymous) {
      expect(response.statusCode).toBe(401);
      expect(response.json<{ code: string }>().code).toBe('AUTH_REQUIRED');
    }
  });

  it("never leaks another user's row and hides inaccessible projects", async () => {
    const fixture = await seedAlpha(harness.db);
    const alphaRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'Private alpha row',
    });
    const runnerRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: null,
      kind: 'runner_offline',
      title: 'build-box',
      episodeKey: CLOCK.toISOString(),
    });

    const foreignPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/notifications/${alphaRow.id}/read`,
      headers: await sessionHeaders(fixture.viewer),
    });
    expect(foreignPatch.statusCode).toBe(404);
    expect(foreignPatch.json<{ code: string }>().code).toBe('NOT_FOUND');
    expect(foreignPatch.body).not.toContain('Private alpha row');
    expect(await notificationsOf(fixture.viewer)).toHaveLength(0);
    expect(await unreadCountOf(fixture.viewer)).toBe(0);

    await harness.db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, fixture.project.workspaceId),
          eq(workspaceMembers.userId, fixture.owner.id),
        ),
      );

    const remaining = await notificationsOf(fixture.owner);
    expect(remaining.map((item) => item.id)).toEqual([runnerRow.id]);
    expect(await unreadCountOf(fixture.owner)).toBe(1);
    expect(remaining.map((item) => item.id)).not.toContain(alphaRow.id);
    const stored = await harness.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, fixture.owner.id),
          eq(notifications.projectId, fixture.project.id),
        ),
      );
    expect(stored).toHaveLength(1);
  });

  it('counts unread only over member projects', async () => {
    const fixture = await seedAlpha(harness.db);
    const admin = await seedUser(harness.db, { isAdmin: true, name: 'Admin' });
    const privateRow = await seedNotification(harness.db, {
      userId: admin.id,
      projectId: fixture.project.id,
      title: 'Private alpha row',
    });
    const runnerRow = await seedNotification(harness.db, {
      userId: admin.id,
      projectId: null,
      kind: 'runner_offline',
      title: 'build-box',
      episodeKey: CLOCK.toISOString(),
    });

    expect(await unreadCountOf(admin)).toBe(1);
    const inbox = await notificationsOf(admin);
    expect(inbox.map((item) => item.id)).toEqual([runnerRow.id]);
    expect(inbox[0]?.project).toBeNull();
    expect(inbox.map((item) => item.id)).not.toContain(privateRow.id);

    await addWorkspaceMember(harness.db, fixture.project.workspaceId, admin.id, 'viewer');
    expect(await unreadCountOf(admin)).toBe(2);
    expect((await notificationsOf(admin)).map((item) => item.id).sort()).toEqual(
      [runnerRow.id, privateRow.id].sort(),
    );
  });

  it('keeps the notification reads within the statement budget', async () => {
    const fixture = await seedAlpha(harness.db);
    const headers = await sessionHeaders(fixture.owner);
    const rows = [
      await seedNotification(harness.db, { userId: fixture.owner.id, projectId: fixture.project.id }),
      await seedNotification(harness.db, { userId: fixture.owner.id, projectId: fixture.project.id }),
      await seedNotification(harness.db, { userId: fixture.owner.id, projectId: fixture.project.id }),
    ];

    const counted = await captureQueries(harness.pool, () =>
      harness.app.inject({ method: 'GET', url: '/api/notifications/unread-count', headers }),
    );
    expect(counted.result.statusCode).toBe(200);
    expect(counted.result.json<NotificationUnreadCount>()).toEqual({ count: 3 });
    expect(counted.count).toBeGreaterThanOrEqual(1);
    expect(counted.count).toBeLessThanOrEqual(3);

    const listed = await captureQueries(harness.pool, () =>
      harness.app.inject({ method: 'GET', url: '/api/notifications', headers }),
    );
    expect(listed.result.statusCode).toBe(200);
    expect(listed.result.json<NotificationList>().unreadCount).toBe(3);
    expect(listed.count).toBeGreaterThanOrEqual(1);
    expect(listed.count).toBeLessThanOrEqual(4);

    const target = rows[0];
    if (target === undefined) throw new Error('budget fixture row is absent');
    await harness.app.inject({ method: 'PATCH', url: `/api/notifications/${target.id}/read`, headers });
    expect((await get(fixture.owner, '/api/notifications/unread-count')).json<NotificationUnreadCount>()).toEqual({
      count: 2,
    });

    const control = await captureQueries(harness.pool, async () => {
      await harness.pool.query('select 1');
      await harness.pool.query('select 1');
    });
    expect(control.count).toBe(2);
  });

  it('resolves the question, task and workspace pointers of each kind', async () => {
    const fixture = await seedAlpha(harness.db);
    const questionId = '00000000-0000-4000-8000-000000000201';
    const job = first(
      await harness.db
        .insert(jobs)
        .values({
          intentId: fixture.intent.id,
          runtime: 'test',
          status: 'succeeded',
          attempt: 1,
          payload: {
            kind: 'verify',
            prompt: 'verify alpha-task',
            context: '',
            limits: { timeoutSeconds: 3600 },
            taskId: 'task-1',
            dependsOn: [],
            gateCriteria: ['tests'],
          },
        })
        .returning(),
      'gate job',
    );
    const escalationRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      intentId: fixture.intent.id,
      kind: 'escalation',
      sourceId: questionId,
      resolvedAt: CLOCK,
    });
    const jobRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      intentId: fixture.intent.id,
      kind: 'gate_failed',
      sourceId: job.id,
    });
    const fallbackRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      intentId: fixture.intent.id,
      kind: 'gate_failed',
      sourceId: fixture.intent.id,
    });
    const runnerRow = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'runner_offline',
      intentId: null,
      episodeKey: CLOCK.toISOString(),
    });

    const items = (await get(fixture.owner, '/api/notifications')).json<NotificationList>().items;
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get(escalationRow.id)?.questionId).toBe(questionId);
    expect(byId.get(escalationRow.id)?.taskId).toBeNull();
    expect(byId.get(jobRow.id)?.taskId).toBe('task-1');
    expect(byId.get(jobRow.id)?.questionId).toBeNull();
    expect(byId.get(fallbackRow.id)?.taskId).toBeNull();
    expect(byId.get(runnerRow.id)?.intentId).toBeNull();
    expect(byId.get(runnerRow.id)?.workspaceId).toBe(fixture.project.workspaceId);
  });

  it('filters the journal by unread, read, resolved and history', async () => {
    const fixture = await seedAlpha(harness.db);
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'unread',
    });
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'read',
      readAt: daysBefore(1),
      createdAt: daysBefore(1),
    });
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'resolved',
      readAt: daysBefore(1),
      resolvedAt: daysBefore(1),
      createdAt: daysBefore(1),
    });

    const titlesOf = async (status: string): Promise<string[]> =>
      (await get(fixture.owner, `/api/notifications?status=${status}`))
        .json<NotificationList>()
        .items.map((item) => item.title);

    expect(await titlesOf('unread')).toEqual(['unread']);
    expect(await titlesOf('read')).toEqual(['read']);
    expect(await titlesOf('resolved')).toEqual(['resolved']);
    expect((await titlesOf('history')).sort()).toEqual(['read', 'resolved']);

    const history = (await get(fixture.owner, '/api/notifications?status=history')).json<NotificationList>();
    expect(history.unreadCount).toBe(1);

    const rejected = await get(fixture.owner, '/api/notifications?status=all');
    expect(rejected.statusCode).toBe(400);
  });

  it('cleanup drops only rows older than ninety days', async () => {
    const fixture = await seedAlpha(harness.db);
    const old = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'old',
      createdAt: new Date('2026-08-29T00:00:00.000Z'),
    });
    const boundary = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'boundary',
      createdAt: new Date('2026-08-30T00:00:00.000Z'),
    });
    const boundaryRead = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      title: 'boundary read',
      readAt: new Date('2026-08-31T12:00:00.000Z'),
      createdAt: new Date('2026-08-31T00:00:00.000Z'),
    });

    expect(await cleanupNotifications(harness, CLOCK)).toBe(1);
    expect(await cleanupNotifications(harness, CLOCK)).toBe(0);
    const afterDayOne = await harness.db.select().from(notifications);
    expect(afterDayOne.map((row) => row.id).sort()).toEqual([boundary.id, boundaryRead.id].sort());
    expect(afterDayOne.map((row) => row.id)).not.toContain(old.id);
    expect(await unreadCountOf(fixture.owner)).toBe(1);

    clock = new Date('2026-11-29T00:00:00.000Z');
    expect(await cleanupNotifications(harness, clock)).toBe(1);
    const afterDayTwo = await harness.db.select().from(notifications);
    expect(afterDayTwo.map((row) => row.id)).toEqual([boundaryRead.id]);
    expect(await unreadCountOf(fixture.owner)).toBe(0);
  });

  it('scopes the unread count and the list to one workspace', async () => {
    const fixture = await seedAlpha(harness.db);
    const design = await seedWorkspace(harness.db, 'design', 'Дизайн-система');
    await addWorkspaceMember(harness.db, design.id, fixture.owner.id, 'owner');
    const designProject = await seedProjectInWorkspace(
      harness.db,
      design.id,
      fixture.owner.id,
      'design',
      'Design',
    );
    const designIntent = first(
      await harness.db
        .insert(intents)
        .values({
          projectId: designProject.id,
          title: 'Design intent',
          statement: 'Design statement.',
          status: 'draft',
          createdBy: fixture.owner.id,
        })
        .returning(),
      'design intent',
    );

    for (const title of ['alpha one', 'alpha two', 'alpha three']) {
      await seedNotification(harness.db, {
        userId: fixture.owner.id,
        projectId: fixture.project.id,
        intentId: fixture.intent.id,
        kind: 'acceptance',
        title,
      });
    }
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: designProject.id,
      intentId: designIntent.id,
      kind: 'acceptance',
      title: 'design row',
    });
    await seedWorkspace(harness.db, 'elsewhere', 'Elsewhere');

    const listIn = async (workspace: string): Promise<NotificationList> =>
      (await get(fixture.owner, `/api/notifications?workspace=${workspace}`)).json<NotificationList>();
    const countIn = async (workspace: string): Promise<number> =>
      (await get(fixture.owner, `/api/notifications/unread-count?workspace=${workspace}`)).json<NotificationUnreadCount>().count;

    expect(await countIn('alpha')).toBe(3);
    expect(await countIn('design')).toBe(1);
    expect(await unreadCountOf(fixture.owner)).toBe(4);
    expect((await listIn('alpha')).items.map((item) => item.title).sort()).toEqual([
      'alpha one',
      'alpha three',
      'alpha two',
    ]);
    expect((await listIn('design')).items.map((item) => item.title)).toEqual(['design row']);
    const forbidden = await get(fixture.owner, '/api/notifications/unread-count?workspace=elsewhere');
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json<{ code: string }>().code).toBe('FORBIDDEN');
  });
});
