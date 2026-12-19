import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { SkillSchema } from '@intentra/contracts';
import { auditLog, skills, type UserRow } from '../src/db/schema.js';
import { HttpError } from '../src/errors.js';
import { createSkillSourceFetcher, parseSkillSourceDocument } from '../src/agents/skill-source.js';
import {
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  type Harness,
} from './harness.js';

const SOURCE = 'https://raw.githubusercontent.com/example/skill/main/SKILL.md';
const RAW_WITH_FRONT_MATTER = `---
name: example
description: |
  An external skill
---

# Example

Use the source.
`;

describe('skill source document parsing', () => {
  it('strips the front matter and trims the body', () => {
    expect(parseSkillSourceDocument(RAW_WITH_FRONT_MATTER)).toBe('# Example\n\nUse the source.');
    expect(parseSkillSourceDocument('  # Plain body\n')).toBe('# Plain body');
    expect(parseSkillSourceDocument('\uFEFF---\nname: x\n---\n# Body')).toBe('# Body');
  });

  it('rejects empty, unclosed and oversized documents', () => {
    expect(() => parseSkillSourceDocument('   ')).toThrow(HttpError);
    expect(() => parseSkillSourceDocument('---\nname: x\n# no closing delimiter')).toThrow(HttpError);
    expect(() => parseSkillSourceDocument('x'.repeat(8193))).toThrow(HttpError);
  });
});

describe('skill source fetch guards', () => {
  const fetcher = createSkillSourceFetcher();

  it('rejects a source that is not an https URL on the default port', async () => {
    for (const url of [
      'http://example.com/SKILL.md',
      'https://user:secret@example.com/SKILL.md',
      'https://example.com:444/SKILL.md',
      'not a url',
    ]) {
      await expect(fetcher.fetch(url)).rejects.toMatchObject({ code: 'VALIDATION' });
    }
  });

  it('rejects a source that resolves to a private address', async () => {
    await expect(fetcher.fetch('https://127.0.0.1/SKILL.md')).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(fetcher.fetch('https://10.0.0.1/SKILL.md')).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});

describe.skipIf(!hasDatabase)('skill source refresh', () => {
  let harness: Harness;
  let admin: UserRow;
  let headers: Record<string, string>;
  let fetchImpl: (url: string) => Promise<string>;
  const fetched: string[] = [];

  beforeAll(async () => {
    harness = await createHarness(
      {},
      {
        skillSource: {
          fetch(url) {
            fetched.push(url);
            return fetchImpl(url);
          },
        },
      },
    );
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    fetched.length = 0;
    fetchImpl = async () => RAW_WITH_FRONT_MATTER;
    await resetDatabase(harness.db);
    admin = await seedUser(harness.db, { isAdmin: true });
    headers = authCookie(await seedSession(harness.db, admin.id));
  });

  const inject = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>) =>
    harness.app.inject({
      method,
      url,
      headers,
      ...(payload === undefined ? {} : { payload }),
    });

  const createSkill = async (sourceUrl: string | null = SOURCE) => {
    const created = await inject('POST', '/api/admin/skills', {
      slug: 'example-skill',
      title: 'Example skill',
      description: 'An external skill',
      body: 'Old body',
      ...(sourceUrl === null ? {} : { sourceUrl }),
    });
    expect(created.statusCode).toBe(201);
    return SkillSchema.parse(created.json());
  };

  it('fetches the body from the source and keeps the title and description', async () => {
    const skill = await createSkill();
    const response = await inject('POST', `/api/admin/skills/${skill.id}/refresh-source`);
    expect(response.statusCode).toBe(200);
    const updated = SkillSchema.parse(response.json());
    expect(updated.body).toBe('# Example\n\nUse the source.');
    expect(updated.title).toBe('Example skill');
    expect(updated.description).toBe('An external skill');
    expect(updated.sourceUrl).toBe(SOURCE);
    expect(updated.sourceUpdatedAt).not.toBeNull();
    expect(fetched).toEqual([SOURCE]);

    const audits = await harness.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'skill.refresh'));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'skill.refresh',
      target: 'example-skill',
      meta: { sourceUrl: SOURCE },
    });
  });

  it('rejects a skill without a source URL', async () => {
    const skill = await createSkill(null);
    const response = await inject('POST', `/api/admin/skills/${skill.id}/refresh-source`);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'VALIDATION' });
    expect(fetched).toHaveLength(0);
  });

  it('maps a failed or invalid source to 502 and keeps the old body', async () => {
    const skill = await createSkill();

    fetchImpl = async () => {
      throw new HttpError('UPSTREAM_FAILED', 'source is down');
    };
    const failed = await inject('POST', `/api/admin/skills/${skill.id}/refresh-source`);
    expect(failed.statusCode).toBe(502);
    expect(failed.json()).toMatchObject({ code: 'UPSTREAM_FAILED' });

    fetchImpl = async () => {
      throw new Error('unexpected failure');
    };
    const generic = await inject('POST', `/api/admin/skills/${skill.id}/refresh-source`);
    expect(generic.statusCode).toBe(502);

    fetchImpl = async () => '   ';
    const empty = await inject('POST', `/api/admin/skills/${skill.id}/refresh-source`);
    expect(empty.statusCode).toBe(502);

    const [row] = await harness.db.select().from(skills).where(eq(skills.id, skill.id));
    expect(row?.body).toBe('Old body');
    expect(row?.sourceUpdatedAt).toBeNull();
  });
});
