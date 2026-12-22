import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { WorkflowList } from '@intentra/contracts';
import {
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  type Harness,
} from './harness.js';

describe.skipIf(!hasDatabase)('workflows API', () => {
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

  it('serves all twelve workflows to an authenticated user', async () => {
    const user = await seedUser(harness.db);
    const cookie = authCookie(await seedSession(harness.db, user.id));
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/workflows',
      headers: cookie,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<WorkflowList>();
    expect(body.items).toHaveLength(12);
    expect(body.items.filter((item) => item.scope === 'intent').map((item) => item.id)).toEqual([
      'delivery',
      'quick-fix',
      'bugfix',
      'project-setup',
      'research',
      'study',
    ]);
    expect(body.items.filter((item) => item.scope === 'task').map((item) => item.id)).toEqual([
      'feature-delivery',
      'quick-fix',
      'bugfix',
      'test-authoring',
      'research',
      'docs',
    ]);
  });

  it('requires an authenticated user', async () => {
    const response = await harness.app.inject({ method: 'GET', url: '/api/workflows' });
    expect(response.statusCode).toBe(401);
    expect(response.json<{ code: string; message: string }>()).toMatchObject({
      code: 'AUTH_REQUIRED',
      message: 'Authentication required',
    });
  });
});
