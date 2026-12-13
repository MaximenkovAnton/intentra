import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { QuestionBatch, SseEvent } from '@intentra/contracts';
import {
  NotificationCreatedDataSchema,
  NotificationReadDataSchema,
  SseEventSchema,
} from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  seedWorkspace,
  type Harness,
} from './harness.js';
import { openEventStream } from './sse.js';
import {
  escalations,
  intents,
  notifications,
  projects,
  workspaceMembers,
  type IntentRow,
  type ProjectRow,
  type UserRow,
} from '../src/db/schema.js';
import {
  notifyAcceptanceResolved,
  notifyEscalationCreated,
  notifyEscalationResolved,
} from '../src/notifications/service.js';
import { answerQuestionBatch, storeQuestionBatch } from '../src/intents/service.js';

const CLOCK = new Date('2026-11-28T00:00:00.000Z');

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

const framesOf = (buffer: string): SseEvent[] =>
  buffer
    .split('\n\n')
    .flatMap((block) => {
      const line = block.split('\n').find((entry) => entry.startsWith('data: '));
      if (line === undefined) return [];
      return [JSON.parse(line.slice('data: '.length)) as SseEvent];
    });

interface Fixture {
  readonly recipient: UserRow;
  readonly viewer: UserRow;
  readonly project: ProjectRow;
  readonly intent: IntentRow;
}

async function seedFixture(db: Harness['db']): Promise<Fixture> {
  const recipient = await seedUser(db, { name: 'Recipient' });
  const viewer = await seedUser(db, { name: 'Viewer' });
  const workspace = await seedWorkspace(db, 'alpha', 'Alpha');
  const project = first(
    await db
      .insert(projects)
      .values({ key: 'alpha', name: 'Alpha', createdBy: recipient.id, workspaceId: workspace.id })
      .returning(),
    'alpha project',
  );
  await addWorkspaceMember(db, workspace.id, recipient.id, 'owner');
  await addWorkspaceMember(db, workspace.id, viewer.id, 'viewer');
  const intent = first(
    await db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Alpha rollout',
        statement: 'Ship the alpha rollout.',
        status: 'building',
        createdBy: recipient.id,
      })
      .returning(),
    'alpha intent',
  );
  return { recipient, viewer, project, intent };
}

describe.skipIf(!hasDatabase)('notification events', () => {
  let harness: Harness;
  let address = '';
  let fixture: Fixture;

  beforeAll(async () => {
    harness = await createHarness({}, { now: () => CLOCK, sseHeartbeatMs: 50 });
    address = await harness.app.listen({ port: 0, host: '127.0.0.1' });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
    fixture = await seedFixture(harness.db);
  });

  const sessionHeaders = async (user: UserRow): Promise<{ cookie: string; origin: string }> =>
    authCookie(await seedSession(harness.db, user.id));

  const marker = (projectId: string): SseEvent =>
    harness.events.publish({
      type: 'intent.updated',
      projectId,
      data: { intentId: fixture.intent.id },
    });

  const createEscalation = async (): Promise<string> => {
    const escalation = first(
      await harness.db
        .insert(escalations)
        .values({
          intentId: fixture.intent.id,
          stage: 'build',
          question: 'Which path?',
          context: 'Two paths are valid.',
          defaultOption: 'a',
          status: 'open',
        })
        .returning(),
      'escalation',
    );
    await notifyEscalationCreated(harness, {
      escalationId: escalation.id,
      intentId: fixture.intent.id,
      projectId: fixture.project.id,
      title: fixture.intent.title,
      actorUserId: fixture.viewer.id,
    });
    return escalation.id;
  };

  it('delivers notification frames only to their recipient on live and replay', async () => {
    const recipientHeaders = await sessionHeaders(fixture.recipient);
    const viewerHeaders = await sessionHeaders(fixture.viewer);
    const before = marker(fixture.project.id);

    const recipientStream = await openEventStream(address, recipientHeaders.cookie, {});
    const viewerStream = await openEventStream(address, viewerHeaders.cookie, {});
    const projectStream = await openEventStream(address, recipientHeaders.cookie, { project: 'alpha' });
    try {
      // 1. Live: only the recipient receives notification.created.
      const escalationId = await createEscalation();
      const recipientCreated = await recipientStream.readUntil((buffer) =>
        buffer.includes('event: notification.created'),
      );
      const createdFrame = framesOf(recipientCreated).find((frame) => frame.type === 'notification.created');
      expect(createdFrame).toBeDefined();
      expect(createdFrame?.projectId).toBeNull();
      expect(createdFrame?.recipientUserId).toBe(fixture.recipient.id);
      const createdData = NotificationCreatedDataSchema.parse(createdFrame?.data ?? {});
      expect(createdData.kind).toBe('escalation');
      expect(createdData.unreadCount).toBe(1);

      const afterCreatedMarker = marker(fixture.project.id);
      await viewerStream.readUntil((buffer) => buffer.includes(afterCreatedMarker.id));
      await recipientStream.readUntil((buffer) => buffer.includes(afterCreatedMarker.id));

      // 2. Live: the recipient marks it read; the no-op patch publishes nothing.
      const patch = async (): Promise<number> => {
        const response = await harness.app.inject({
          method: 'PATCH',
          url: `/api/notifications/${createdData.notificationId}/read`,
          headers: recipientHeaders,
        });
        return response.statusCode;
      };
      expect(await patch()).toBe(200);
      const afterReadMarker = marker(fixture.project.id);
      const recipientAfterRead = await recipientStream.readUntil((buffer) =>
        buffer.includes(afterReadMarker.id),
      );
      const viewerAfterRead = await viewerStream.readUntil((buffer) => buffer.includes(afterReadMarker.id));
      const readFrame = framesOf(recipientAfterRead).find((frame) => frame.type === 'notification.read');
      expect(readFrame).toBeDefined();
      expect(readFrame?.recipientUserId).toBe(fixture.recipient.id);
      expect(readFrame?.projectId).toBeNull();
      expect(NotificationReadDataSchema.parse(readFrame?.data ?? {}).readAll).toBe(false);
      expect(viewerAfterRead).not.toContain('notification.created');
      expect(viewerAfterRead).not.toContain('notification.read');

      const readsBeforeNoop = (recipientAfterRead.match(/event: notification\.read/g) ?? []).length;
      expect(await patch()).toBe(200);
      const afterNoopMarker = marker(fixture.project.id);
      const afterNoop = await recipientStream.readUntil((buffer) => buffer.includes(afterNoopMarker.id));
      const readsAfterNoop = (afterNoop.match(/event: notification\.read/g) ?? []).length;
      expect(readsAfterNoop).toBe(readsBeforeNoop);

      // 3. A frame without recipientUserId reaches nobody.
      const anonymousNotification = harness.events.publish({
        type: 'notification.created',
        projectId: null,
        data: { notificationId: randomUUID(), kind: 'escalation', title: 'x', unreadCount: 1 },
      });
      const afterAnonymousMarker = marker(fixture.project.id);
      const recipientAfterAnonymous = await recipientStream.readUntil((buffer) =>
        buffer.includes(afterAnonymousMarker.id),
      );
      const viewerAfterAnonymous = await viewerStream.readUntil((buffer) =>
        buffer.includes(afterAnonymousMarker.id),
      );
      expect(recipientAfterAnonymous).not.toContain(anonymousNotification.id);
      expect(viewerAfterAnonymous).not.toContain(anonymousNotification.id);

      // 4. The project-scoped stream carries neither notification type.
      const secondEscalationId = await createEscalation();
      const secondRow = first(
        await harness.db
          .select({ id: notifications.id })
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, fixture.recipient.id),
              eq(notifications.sourceId, secondEscalationId),
            ),
          ),
        'second notification',
      );
      const secondPatch = await harness.app.inject({
        method: 'PATCH',
        url: `/api/notifications/${secondRow.id}/read`,
        headers: recipientHeaders,
      });
      expect(secondPatch.statusCode).toBe(200);
      const afterProjectMarker = marker(fixture.project.id);
      const projectBuffer = await projectStream.readUntil((buffer) =>
        buffer.includes(afterProjectMarker.id),
      );
      expect(projectBuffer).not.toContain('event: notification.created');
      expect(projectBuffer).not.toContain('event: notification.read');

      // 5. The resolve paths publish no notification frame.
      const beforeResolve = marker(fixture.project.id);
      await notifyEscalationResolved(harness, escalationId);
      await notifyAcceptanceResolved(harness, fixture.intent.id);
      const afterResolve = marker(fixture.project.id);

      // 6. Replay: A gets its own frames, B gets neither.
      const recipientReplay = await openEventStream(address, recipientHeaders.cookie, {
        lastEventId: before.id,
      });
      try {
        const replayed = await recipientReplay.readUntil(
          (buffer) => buffer.includes('event: notification.created') && buffer.includes('event: notification.read'),
        );
        expect(replayed).toContain('event: notification.created');
        expect(replayed).toContain('event: notification.read');
      } finally {
        recipientReplay.abort();
      }

      const viewerReplay = await openEventStream(address, viewerHeaders.cookie, {
        lastEventId: before.id,
      });
      try {
        const replayed = await viewerReplay.readUntil((buffer) => buffer.includes(afterResolve.id));
        expect(replayed).not.toContain('notification.');
      } finally {
        viewerReplay.abort();
      }

      const resolveReplay = await openEventStream(address, recipientHeaders.cookie, {
        lastEventId: beforeResolve.id,
      });
      try {
        const replayed = await resolveReplay.readUntil((buffer) => buffer.includes(afterResolve.id));
        expect(replayed).not.toContain('notification.');
      } finally {
        resolveReplay.abort();
      }
    } finally {
      recipientStream.abort();
      viewerStream.abort();
      projectStream.abort();
    }
  });

  it('carries workspaceId and delivers a project-less intent event to its workspace stream', async () => {
    const countOf = (buffer: string, id: string): number =>
      framesOf(buffer).filter((frame) => frame.id === id).length;
    const member = await seedUser(harness.db, { name: 'Scope Owner' });
    const outsider = await seedUser(harness.db, { name: 'Other Owner' });
    const removed = await seedUser(harness.db, { name: 'Removed Viewer' });
    const demo = await seedWorkspace(harness.db, 'demo', 'Demo');
    const other = await seedWorkspace(harness.db, 'other', 'Other Workspace');
    const coreProject = first(
      await harness.db
        .insert(projects)
        .values({ key: 'core', name: 'Core', createdBy: member.id, workspaceId: demo.id })
        .returning(),
      'core project',
    );
    const webProject = first(
      await harness.db
        .insert(projects)
        .values({ key: 'web', name: 'Web', createdBy: outsider.id, workspaceId: other.id })
        .returning(),
      'web project',
    );
    await addWorkspaceMember(harness.db, demo.id, member.id, 'owner');
    await addWorkspaceMember(harness.db, other.id, outsider.id, 'owner');
    await addWorkspaceMember(harness.db, demo.id, removed.id, 'viewer');
    await addWorkspaceMember(harness.db, other.id, removed.id, 'viewer');

    const memberHeaders = await sessionHeaders(member);
    const outsiderHeaders = await sessionHeaders(outsider);
    const removedHeaders = await sessionHeaders(removed);

    const memberStream = await openEventStream(address, memberHeaders.cookie, {});
    const outsiderStream = await openEventStream(address, outsiderHeaders.cookie, {});
    const coreStream = await openEventStream(address, memberHeaders.cookie, { project: 'core' });
    const webStream = await openEventStream(address, outsiderHeaders.cookie, { project: 'web' });
    const removedStream = await openEventStream(address, removedHeaders.cookie, {});
    try {
      const projectLess = harness.events.publish({
        type: 'intent.updated',
        projectId: null,
        workspaceId: demo.id,
        data: { intentId: fixture.intent.id },
      });
      expect(SseEventSchema.parse(projectLess).workspaceId).toBe(demo.id);
      const memberMarker = harness.events.publish({
        type: 'intent.updated',
        projectId: null,
        workspaceId: demo.id,
        data: { intentId: fixture.intent.id },
      });
      const outsiderMarker = harness.events.publish({
        type: 'intent.updated',
        projectId: null,
        workspaceId: other.id,
        data: { intentId: fixture.intent.id },
      });

      const memberBuffer = await memberStream.readUntil((buffer) => buffer.includes(memberMarker.id));
      expect(countOf(memberBuffer, projectLess.id)).toBe(1);
      const memberFrame = framesOf(memberBuffer).find((frame) => frame.id === projectLess.id);
      expect(SseEventSchema.parse(memberFrame).workspaceId).toBe(demo.id);
      expect(memberFrame?.type).toBe('intent.updated');

      const outsiderBuffer = await outsiderStream.readUntil((buffer) =>
        buffer.includes(outsiderMarker.id),
      );
      expect(countOf(outsiderBuffer, projectLess.id)).toBe(0);
      expect(countOf(outsiderBuffer, memberMarker.id)).toBe(0);

      const coreEvent = harness.events.publish({
        type: 'intent.updated',
        projectId: coreProject.id,
        workspaceId: demo.id,
        data: { intentId: fixture.intent.id },
      });
      const webMarker = harness.events.publish({
        type: 'intent.updated',
        projectId: webProject.id,
        workspaceId: other.id,
        data: { intentId: fixture.intent.id },
      });
      const coreBuffer = await coreStream.readUntil((buffer) => buffer.includes(coreEvent.id));
      expect(countOf(coreBuffer, coreEvent.id)).toBe(1);
      expect(coreBuffer).not.toContain(webMarker.id);
      const webBuffer = await webStream.readUntil((buffer) => buffer.includes(webMarker.id));
      expect(countOf(webBuffer, coreEvent.id)).toBe(0);
      expect(countOf(webBuffer, webMarker.id)).toBe(1);

      const beforeRemoval = harness.events.publish({
        type: 'intent.updated',
        projectId: null,
        workspaceId: demo.id,
        data: { intentId: fixture.intent.id },
      });
      await removedStream.readUntil((buffer) => buffer.includes(beforeRemoval.id));
      await harness.db
        .delete(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, demo.id), eq(workspaceMembers.userId, removed.id)),
        );
      const afterRemoval = harness.events.publish({
        type: 'intent.updated',
        projectId: null,
        workspaceId: demo.id,
        data: { intentId: fixture.intent.id },
      });
      const otherAfterRemoval = harness.events.publish({
        type: 'intent.updated',
        projectId: null,
        workspaceId: other.id,
        data: { intentId: fixture.intent.id },
      });
      const removedBuffer = await removedStream.readUntil((buffer) =>
        buffer.includes(otherAfterRemoval.id),
      );
      expect(countOf(removedBuffer, afterRemoval.id)).toBe(0);
      expect(countOf(removedBuffer, otherAfterRemoval.id)).toBe(1);
    } finally {
      memberStream.abort();
      outsiderStream.abort();
      coreStream.abort();
      webStream.abort();
      removedStream.abort();
    }
  });

  it('emits one batch event instead of the per-question escalation events', async () => {
    const seen: SseEvent[] = [];
    const unsubscribe = harness.events.subscribe((event) => seen.push(event));
    const intent = first(
      await harness.db
        .insert(intents)
        .values({
          projectId: fixture.project.id,
          workspaceId: fixture.project.workspaceId,
          title: 'Batch intent',
          statement: 'One batch of two questions.',
          status: 'clarifying',
          createdBy: fixture.recipient.id,
        })
        .returning(),
      'batch intent',
    );
    const batch: QuestionBatch = {
      batchId: 'batch-sse-1',
      questions: [
        {
          id: 'q1',
          kind: 'scope',
          stage: 'intake',
          question: 'Какие проекты затронуть?',
          context: 'The workspace has one project.',
          trigger: 'E5',
          options: [
            { id: 'o1', label: 'Alpha', projectKeys: ['alpha'] },
            { id: 'o2', label: 'All projects', projectKeys: ['alpha'] },
          ],
          defaultOption: 'o1',
        },
        {
          id: 'q2',
          kind: 'decision',
          stage: 'intake',
          question: 'Which store backs the queue?',
          context: 'Both options fit the budget.',
          trigger: 'E2',
          options: [
            { id: 'a', label: 'Postgres' },
            { id: 'b', label: 'SQLite' },
          ],
          defaultOption: 'a',
        },
      ],
    };
    const stored = await storeQuestionBatch(
      harness,
      { kind: 'agent', id: 'runner-1' },
      intent,
      batch,
    );
    const [scopeRow, decisionRow] = stored;
    if (scopeRow === undefined || decisionRow === undefined) {
      throw new Error('the batch was not stored');
    }
    const created = seen.filter((event) => event.type === 'question.batch_created');
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      projectId: fixture.project.id,
      workspaceId: fixture.project.workspaceId,
    });
    expect(created[0]?.data).toMatchObject({
      batchId: batch.batchId,
      questionIds: [scopeRow.id, decisionRow.id],
      intentId: intent.id,
    });

    seen.length = 0;
    await answerQuestionBatch(
      harness,
      { kind: 'user', id: fixture.recipient.id },
      intent,
      {
        batchId: batch.batchId,
        answers: [
          { escalationId: scopeRow.id, projectKeys: ['alpha'] },
          { escalationId: decisionRow.id, optionId: 'b' },
        ],
      },
    );
    const answered = seen.filter((event) => event.type === 'question.batch_answered');
    expect(answered).toHaveLength(1);
    expect(answered[0]).toMatchObject({
      projectId: fixture.project.id,
      workspaceId: fixture.project.workspaceId,
    });
    expect(answered[0]?.data).toMatchObject({
      batchId: batch.batchId,
      questionIds: [scopeRow.id, decisionRow.id],
      intentId: intent.id,
      status: 'answered',
    });
    const types: string[] = seen.map((event) => event.type);
    expect(types.includes('escalation.created')).toBe(false);
    expect(types.includes('escalation.answered')).toBe(false);
    unsubscribe();
  });
});
