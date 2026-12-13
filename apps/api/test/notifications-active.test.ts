import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ActiveNotificationList } from '@intentra/contracts';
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
import { intents, notifications, projects, runners, type IntentRow, type ProjectRow, type RunnerRow, type UserRow } from '../src/db/schema.js';

const CLOCK = new Date('2026-12-01T00:00:00.000Z');
const HOUR = 60 * 60 * 1_000;
const hoursBefore = (hours: number): Date => new Date(CLOCK.getTime() - hours * HOUR);

const first = <T>(rows: readonly T[], what: string): T => {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: insert returned no row`);
  return row;
};

interface Fixture {
  readonly owner: UserRow;
  readonly viewer: UserRow;
  readonly stranger: UserRow;
  readonly project: ProjectRow;
  readonly runner: RunnerRow;
  readonly alpha: IntentRow;
  readonly beta: IntentRow;
}

const seedFixture = async (db: Harness['db']): Promise<Fixture> => {
  const owner = await seedUser(db, { name: 'Owner' });
  const viewer = await seedUser(db, { name: 'Viewer' });
  const stranger = await seedUser(db, { name: 'Stranger' });
  const workspace = await seedWorkspace(db, 'platform', 'Platform');
  const project = first(
    await db
      .insert(projects)
      .values({ key: 'alpha', name: 'Alpha', createdBy: owner.id, workspaceId: workspace.id })
      .returning(),
    'alpha project',
  );
  await addWorkspaceMember(db, workspace.id, owner.id, 'owner');
  await addWorkspaceMember(db, workspace.id, viewer.id, 'viewer');
  const alpha = first(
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
  const runner = first(
    await db
      .insert(runners)
      .values({
        name: 'ci-builder',
        ownerUserId: owner.id,
        tokenHash: `token-${randomUUID()}`,
        os: 'linux',
        arch: 'x86_64',
        version: '0.1.0',
      })
      .returning(),
    'runner',
  );
  const beta = first(
    await db
      .insert(intents)
      .values({
        projectId: project.id,
        title: 'Beta rollout',
        statement: 'Ship the beta rollout.',
        status: 'building',
        createdBy: owner.id,
      })
      .returning(),
    'beta intent',
  );
  return { owner, viewer, stranger, project, runner, alpha, beta };
};

interface Seed {
  readonly userId: string;
  readonly projectId: string | null;
  readonly kind: 'escalation' | 'acceptance' | 'gate_failed' | 'runner_offline';
  readonly sourceId?: string;
  readonly title?: string;
  readonly intentId: string | null;
  readonly runnerId?: string | null;
  readonly readAt?: Date | null;
  readonly resolvedAt?: Date | null;
  readonly createdAt: Date;
}

const seedNotification = async (db: Harness['db'], seed: Seed): Promise<string> => {
  const row = first(
    await db
      .insert(notifications)
      .values({
        userId: seed.userId,
        projectId: seed.projectId,
        kind: seed.kind,
        sourceId: seed.sourceId ?? randomUUID(),
        episodeKey: '',
        title: seed.title ?? 'Alpha rollout',
        intentId: seed.intentId,
        runnerId: seed.runnerId ?? null,
        readAt: seed.readAt ?? null,
        resolvedAt: seed.resolvedAt ?? null,
        createdAt: seed.createdAt,
      })
      .returning(),
    'notification',
  );
  return row.id;
};

describe.skipIf(!hasDatabase)('active notifications read model', () => {
  let harness: Harness;
  let fixture: Fixture;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
    fixture = await seedFixture(harness.db);
  });

  it('groups unresolved rows by intent and runner, keeps the open-question count and hides read or resolved rows', async () => {
    const oldestQuestion = randomUUID();
    const secondQuestion = randomUUID();
    const oldest = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'escalation',
      sourceId: oldestQuestion,
      title: 'Choose the rollout path',
      intentId: fixture.alpha.id,
      createdAt: hoursBefore(3),
    });
    const second = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'escalation',
      sourceId: secondQuestion,
      title: 'Choose the second path',
      intentId: fixture.alpha.id,
      createdAt: hoursBefore(2),
    });
    const acceptance = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'acceptance',
      title: 'Acceptance ready',
      intentId: fixture.alpha.id,
      createdAt: hoursBefore(1),
    });
    const gate = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'gate_failed',
      title: 'Gate failed',
      intentId: fixture.beta.id,
      createdAt: hoursBefore(4),
    });
    const runner = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'runner_offline',
      title: 'Runner offline',
      intentId: null,
      runnerId: fixture.runner.id,
      createdAt: hoursBefore(5),
    });
    const runnerless = await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'runner_offline',
      title: 'Runner fell silent',
      intentId: null,
      createdAt: hoursBefore(8),
    });
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'escalation',
      intentId: fixture.alpha.id,
      readAt: CLOCK,
      createdAt: hoursBefore(6),
    });
    await seedNotification(harness.db, {
      userId: fixture.owner.id,
      projectId: fixture.project.id,
      kind: 'gate_failed',
      intentId: fixture.beta.id,
      resolvedAt: CLOCK,
      createdAt: hoursBefore(7),
    });

    const headers = authCookie(await seedSession(harness.db, fixture.owner.id));
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/platform/notifications/active',
      headers,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<ActiveNotificationList>();
    expect(body.total).toBe(4);
    expect(body.items.map((item) => item.kind)).toEqual([
      'escalation',
      'gate_failed',
      'runner_offline',
      'runner_offline',
    ]);
    const [grouped] = body.items;
    expect(grouped).toMatchObject({
      id: `intent:${fixture.alpha.id}`,
      kind: 'escalation',
      title: 'Choose the rollout path',
      intentId: fixture.alpha.id,
      questionId: oldestQuestion,
      questionCount: 2,
    });
    expect(grouped?.notificationIds).toEqual([oldest, second, acceptance]);
    expect(grouped?.projectKeys).toEqual(['alpha']);
    expect(grouped?.ageMs).toBeGreaterThanOrEqual(3 * HOUR);
    expect(body.items[1]?.notificationIds).toEqual([gate]);
    expect(body.items[2]?.id).toBe(`notification:${runnerless}`);
    expect(body.items[2]?.runnerId).toBeNull();
    expect(body.items[2]?.notificationIds).toEqual([runnerless]);
    expect(body.items[2]?.projectKeys).toEqual(['alpha']);
    expect(body.items[3]?.id).toBe(`runner:${fixture.runner.id}`);
    expect(body.items[3]?.runnerId).toBe(fixture.runner.id);
    expect(body.items[3]?.notificationIds).toEqual([runner]);
    expect(body.items[3]?.projectKeys).toEqual(['alpha']);
    expect(body.generatedAt).toEqual(expect.any(String));
  });

  it('answers 403 to a user outside the workspace', async () => {
    const headers = authCookie(await seedSession(harness.db, fixture.stranger.id));
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/workspaces/platform/notifications/active',
      headers,
    });
    expect(response.statusCode).toBe(403);
  });
});
