import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  AgentListSchema,
  AgentSchema,
  SkillListSchema,
  SkillSchema,
  type StageKind,
  type StackId,
} from '@intentra/contracts';
import {
  agentSkills,
  agents,
  auditLog,
  intents,
  jobs,
  projects,
  skills,
  type AgentRow,
  type SkillRow,
  type UserRow,
} from '../src/db/schema.js';
import type { AuditAction } from '../src/services/audit.js';
import {
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedUser,
  seedWorkspace,
  type Harness,
} from './harness.js';

interface SkillFixture {
  readonly slug: string;
  readonly title?: string;
  readonly description?: string;
  readonly body?: string;
  readonly builtin?: boolean;
  readonly sourceUrl?: string | null;
  readonly sourceUpdatedAt?: Date | null;
}

interface AgentFixture {
  readonly slug: string;
  readonly title?: string;
  readonly role?: string;
  readonly description?: string;
  readonly goal?: string;
  readonly stages?: readonly StageKind[];
  readonly stacks?: readonly StackId[];
  readonly enabled?: boolean;
  readonly builtin?: boolean;
  readonly fallback?: boolean;
  readonly sortOrder?: number;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type Headers = Record<string, string>;

describe.skipIf(!hasDatabase)('Agent catalogue admin API', () => {
  let harness: Harness;
  let admin: UserRow;
  let headers: Headers;

  beforeAll(async () => {
    harness = await createHarness();
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(async () => {
    await resetDatabase(harness.db);
    admin = await seedUser(harness.db, { isAdmin: true });
    headers = authCookie(await seedSession(harness.db, admin.id));
  });

  const inject = (
    method: Method,
    url: string,
    payload?: Record<string, unknown>,
    requestHeaders: Headers = headers,
  ) =>
    harness.app.inject({
      method,
      url,
      headers: requestHeaders,
      ...(payload === undefined ? {} : { payload }),
    });

  const countRows = async (table: 'agents' | 'skills' | 'agent_skills' | 'audit_log'): Promise<number> => {
    const result = await harness.db.execute<{ count: number }>(
      sql`select count(*)::int as count from ${sql.identifier(table)}`,
    );
    return result.rows[0]?.count ?? -1;
  };

  const auditsFor = async (action: AuditAction) =>
    harness.db.select().from(auditLog).where(eq(auditLog.action, action));

  const insertSkill = async (fixture: SkillFixture): Promise<SkillRow> => {
    const [row] = await harness.db
      .insert(skills)
      .values({
        slug: fixture.slug,
        title: fixture.title ?? fixture.slug,
        description: fixture.description ?? '',
        body: fixture.body ?? '',
        builtin: fixture.builtin ?? false,
        sourceUrl: fixture.sourceUrl ?? null,
        sourceUpdatedAt: fixture.sourceUpdatedAt ?? null,
      })
      .returning();
    if (!row) throw new Error('skill insert returned no row');
    return row;
  };

  const insertAgent = async (fixture: AgentFixture): Promise<AgentRow> => {
    const [row] = await harness.db
      .insert(agents)
      .values({
        slug: fixture.slug,
        title: fixture.title ?? fixture.slug,
        role: fixture.role ?? 'Implementer',
        description: fixture.description ?? '',
        goal: fixture.goal ?? 'goal',
        stages: [...(fixture.stages ?? [])],
        stacks: [...(fixture.stacks ?? [])],
        enabled: fixture.enabled ?? true,
        builtin: fixture.builtin ?? false,
        fallback: fixture.fallback ?? false,
        sortOrder: fixture.sortOrder ?? 0,
      })
      .returning();
    if (!row) throw new Error('agent insert returned no row');
    return row;
  };

  const bind = async (agentId: string, skillId: string): Promise<void> => {
    await harness.db.insert(agentSkills).values({ agentId, skillId });
  };

  it('non-admin is forbidden', async () => {
    const nonAdmin = await seedUser(harness.db, { isAdmin: false });
    const nonAdminHeaders = authCookie(await seedSession(harness.db, nonAdmin.id));
    const id = randomUUID();
    const pairs: ReadonlyArray<{ method: Method; url: string; payload?: Record<string, unknown> }> = [
      { method: 'GET', url: '/api/admin/agents?limit=1' },
      {
        method: 'POST',
        url: '/api/admin/agents',
        payload: { slug: 'probe-agent', title: 'Probe', role: 'Tester', goal: 'x' },
      },
      { method: 'PATCH', url: `/api/admin/agents/${id}`, payload: { title: 'x' } },
      { method: 'DELETE', url: `/api/admin/agents/${id}` },
      { method: 'DELETE', url: `/api/admin/agents/${id}/skills/probe-skill` },
      { method: 'GET', url: '/api/admin/skills?limit=1' },
      { method: 'POST', url: '/api/admin/skills', payload: { slug: 'probe-skill', title: 'Probe', body: 'x' } },
      { method: 'PATCH', url: `/api/admin/skills/${id}`, payload: { title: 'x' } },
      { method: 'DELETE', url: `/api/admin/skills/${id}` },
    ];

    for (const pair of pairs) {
      const response = await inject(pair.method, pair.url, pair.payload, nonAdminHeaders);
      expect(response.statusCode, `${pair.method} ${pair.url}`).toBe(403);
      expect(response.json()).toMatchObject({ code: 'FORBIDDEN' });
    }
    for (const pair of pairs) {
      const response = await inject(pair.method, pair.url, pair.payload, {});
      expect(response.statusCode, `${pair.method} ${pair.url}`).toBe(401);
      expect(response.json()).toMatchObject({ code: 'AUTH_REQUIRED' });
    }

    expect(await countRows('agents')).toBe(0);
    expect(await countRows('skills')).toBe(0);
    expect(await countRows('agent_skills')).toBe(0);
    expect(await countRows('audit_log')).toBe(0);
  });

  it('agent crud', async () => {
    await insertSkill({ slug: 'spring-boot', title: 'Spring Boot', body: 'Spring rules' });

    const created = await inject('POST', '/api/admin/agents', {
      slug: 'java-dev',
      title: 'Java dev',
      role: 'Implementer',
      description: 'Java',
      goal: 'Write Java',
      stages: ['build'],
      stacks: ['java'],
      skillSlugs: ['spring-boot'],
      enabled: true,
      sortOrder: 10,
    });
    expect(created.statusCode).toBe(201);
    const agent = AgentSchema.parse(created.json());
    expect(agent.slug).toBe('java-dev');
    expect(agent.role).toBe('Implementer');
    expect(agent.runs).toBe(0);
    expect(agent.skillSlugs).toEqual(['spring-boot']);
    expect(agent.createdAt).toMatch(/Z$/);
    expect(Object.keys(agent).sort()).toEqual([
      'builtin',
      'createdAt',
      'description',
      'enabled',
      'fallback',
      'goal',
      'id',
      'role',
      'runs',
      'skillSlugs',
      'slug',
      'sortOrder',
      'stacks',
      'stages',
      'title',
      'updatedAt',
    ]);
    expect(await countRows('agents')).toBe(1);
    expect(await countRows('agent_skills')).toBe(1);
    const createdAudits = await auditsFor('agent.create');
    expect(createdAudits).toHaveLength(1);
    expect(createdAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'agent.create',
      target: 'java-dev',
    });
    expect(createdAudits[0]?.meta).toBeNull();

    const patched = await inject('PATCH', `/api/admin/agents/${agent.id}`, {
      title: 'Java developer',
      role: 'Planner',
    });
    expect(patched.statusCode).toBe(200);
    const updated = AgentSchema.parse(patched.json());
    expect(updated.title).toBe('Java developer');
    expect(updated.role).toBe('Planner');
    expect(updated.updatedAt >= agent.createdAt).toBe(true);
    const updatedAudits = await auditsFor('agent.update');
    expect(updatedAudits).toHaveLength(1);
    expect(updatedAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'agent.update',
      target: 'java-dev',
    });
    expect(updatedAudits[0]?.meta).toEqual({ fields: ['role', 'title'] });

    const deleted = await inject('DELETE', `/api/admin/agents/${agent.id}`);
    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe('');
    expect(await countRows('agents')).toBe(0);
    expect(await countRows('agent_skills')).toBe(0);
    const deletedAudits = await auditsFor('agent.delete');
    expect(deletedAudits).toHaveLength(1);
    expect(deletedAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'agent.delete',
      target: 'java-dev',
    });
    expect(deletedAudits[0]?.meta).toEqual({ id: agent.id });
  });

  it('skill crud', async () => {
    const created = await inject('POST', '/api/admin/skills', {
      slug: 'spring-boot',
      title: 'Spring Boot',
      description: 'Boot',
      body: 'Spring rules',
    });
    expect(created.statusCode).toBe(201);
    const skill = SkillSchema.parse(created.json());
    expect(skill.slug).toBe('spring-boot');
    expect(Object.keys(skill).sort()).toEqual([
      'body',
      'builtin',
      'createdAt',
      'description',
      'id',
      'slug',
      'sourceUpdatedAt',
      'sourceUrl',
      'title',
      'updatedAt',
    ]);
    const createdAudits = await auditsFor('skill.create');
    expect(createdAudits).toHaveLength(1);
    expect(createdAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'skill.create',
      target: 'spring-boot',
    });
    expect(createdAudits[0]?.meta).toBeNull();

    const patched = await inject('PATCH', `/api/admin/skills/${skill.id}`, { body: 'Spring rules v2' });
    expect(patched.statusCode).toBe(200);
    expect(SkillSchema.parse(patched.json()).body).toBe('Spring rules v2');
    const updatedAudits = await auditsFor('skill.update');
    expect(updatedAudits).toHaveLength(1);
    expect(updatedAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'skill.update',
      target: 'spring-boot',
    });
    expect(updatedAudits[0]?.meta).toEqual({ fields: ['body'] });

    const deleted = await inject('DELETE', `/api/admin/skills/${skill.id}`);
    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe('');
    const deletedAudits = await auditsFor('skill.delete');
    expect(deletedAudits).toHaveLength(1);
    expect(deletedAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'skill.delete',
      target: 'spring-boot',
    });
    expect(deletedAudits[0]?.meta).toEqual({ id: skill.id });
  });

  it('stores and updates a skill source URL', async () => {
    const source = 'https://raw.githubusercontent.com/example/skill/main/SKILL.md';
    const created = await inject('POST', '/api/admin/skills', {
      slug: 'modern-web-guidance',
      title: 'Modern web guidance',
      body: 'Use the guide.',
      sourceUrl: source,
    });
    expect(created.statusCode).toBe(201);
    const skill = SkillSchema.parse(created.json());
    expect(skill.sourceUrl).toBe(source);
    expect(skill.sourceUpdatedAt).toBeNull();

    const patched = await inject('PATCH', `/api/admin/skills/${skill.id}`, { body: 'Use the new guide.' });
    expect(patched.statusCode).toBe(200);
    expect(SkillSchema.parse(patched.json()).sourceUrl).toBe(source);

    const cleared = await inject('PATCH', `/api/admin/skills/${skill.id}`, { sourceUrl: null });
    expect(cleared.statusCode).toBe(200);
    expect(SkillSchema.parse(cleared.json()).sourceUrl).toBeNull();

    const invalid = await inject('POST', '/api/admin/skills', {
      slug: 'bad-source',
      title: 'Bad source',
      body: 'Body',
      sourceUrl: 'http://example.com/SKILL.md',
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: 'VALIDATION' });
  });

  it('clears the source timestamp when the body or source changes', async () => {
    const sourced = await insertSkill({
      slug: 'sourced-skill',
      sourceUrl: 'https://example.com/SKILL.md',
      sourceUpdatedAt: new Date('2026-12-15T12:00:00.000Z'),
    });
    const bodyPatch = await inject('PATCH', `/api/admin/skills/${sourced.id}`, { body: 'Edited body' });
    expect(bodyPatch.statusCode).toBe(200);
    expect(SkillSchema.parse(bodyPatch.json()).sourceUpdatedAt).toBeNull();

    await harness.db
      .update(skills)
      .set({ sourceUpdatedAt: new Date('2026-12-15T12:00:00.000Z') })
      .where(eq(skills.id, sourced.id));
    const urlPatch = await inject('PATCH', `/api/admin/skills/${sourced.id}`, {
      sourceUrl: 'https://example.com/other.md',
    });
    expect(urlPatch.statusCode).toBe(200);
    expect(SkillSchema.parse(urlPatch.json()).sourceUpdatedAt).toBeNull();
  });

  it('duplicate slug is rejected', async () => {
    const agent = { slug: 'java-dev', title: 'Java dev', role: 'Implementer', goal: 'Write Java' };
    expect((await inject('POST', '/api/admin/agents', agent)).statusCode).toBe(201);
    const duplicateAgent = await inject('POST', '/api/admin/agents', agent);
    expect(duplicateAgent.statusCode).toBe(409);
    expect(duplicateAgent.json()).toMatchObject({ code: 'CONFLICT' });
    expect(await countRows('agents')).toBe(1);
    expect(await auditsFor('agent.create')).toHaveLength(1);

    const skill = { slug: 'spring-boot', title: 'Spring Boot', body: 'x' };
    expect((await inject('POST', '/api/admin/skills', skill)).statusCode).toBe(201);
    const duplicateSkill = await inject('POST', '/api/admin/skills', skill);
    expect(duplicateSkill.statusCode).toBe(409);
    expect(duplicateSkill.json()).toMatchObject({ code: 'CONFLICT' });
    expect(await countRows('skills')).toBe(1);
    expect(await auditsFor('skill.create')).toHaveLength(1);
  });

  it('patch adds skills', async () => {
    const typescript = await insertSkill({ slug: 'typescript-strict' });
    await insertSkill({ slug: 'react-19' });
    const agent = await insertAgent({ slug: 'frontend', stages: ['build'] });
    await bind(agent.id, typescript.id);

    const patched = await inject('PATCH', `/api/admin/agents/${agent.id}`, { skillSlugs: ['react-19'] });
    expect(patched.statusCode).toBe(200);
    const updated = AgentSchema.parse(patched.json());
    expect([...updated.skillSlugs].sort()).toEqual(['react-19', 'typescript-strict']);
    expect(await countRows('agent_skills')).toBe(2);
    const updatedAudits = await auditsFor('agent.update');
    expect(updatedAudits).toHaveLength(1);
    expect(updatedAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'agent.update',
      target: 'frontend',
    });
    expect(updatedAudits[0]?.meta).toEqual({ fields: ['skillSlugs'] });
  });

  it('fallback is protected', async () => {
    const fallback = await insertAgent({ slug: 'general-purpose', fallback: true, stages: [] });

    const disabled = await inject('PATCH', `/api/admin/agents/${fallback.id}`, { enabled: false });
    expect(disabled.statusCode).toBe(409);
    expect(disabled.json()).toMatchObject({ code: 'CONFLICT' });
    const afterDisable = await harness.db.select().from(agents).where(eq(agents.id, fallback.id));
    expect(afterDisable[0]?.enabled).toBe(true);

    const deleted = await inject('DELETE', `/api/admin/agents/${fallback.id}`);
    expect(deleted.statusCode).toBe(409);
    expect(deleted.json()).toMatchObject({ code: 'CONFLICT' });
    expect(await countRows('agents')).toBe(1);

    const renamed = await inject('PATCH', `/api/admin/agents/${fallback.id}`, { title: 'General purpose' });
    expect(renamed.statusCode).toBe(200);

    const unflagged = await inject('PATCH', `/api/admin/agents/${fallback.id}`, { fallback: false });
    expect(unflagged.statusCode).toBe(400);
    expect(unflagged.json()).toMatchObject({ code: 'VALIDATION' });

    const after = await harness.db.select().from(agents).where(eq(agents.id, fallback.id));
    expect(after[0]?.fallback).toBe(true);
    expect(after[0]?.title).toBe('General purpose');
    expect(await auditsFor('agent.update')).toHaveLength(1);

    const builtinAgent = await insertAgent({ slug: 'builtin-agent', builtin: true, stages: [] });
    const disabledBuiltin = await inject('PATCH', `/api/admin/agents/${builtinAgent.id}`, { enabled: false });
    expect(disabledBuiltin.statusCode).toBe(200);
    expect(AgentSchema.parse(disabledBuiltin.json()).enabled).toBe(false);
    const removedBuiltin = await inject('DELETE', `/api/admin/agents/${builtinAgent.id}`);
    expect(removedBuiltin.statusCode).toBe(204);
    expect(await countRows('agents')).toBe(1);

    const builtinSkill = await insertSkill({ slug: 'builtin-skill', builtin: true });
    const retitledBuiltin = await inject('PATCH', `/api/admin/skills/${builtinSkill.id}`, {
      title: 'Builtin skill',
    });
    expect(retitledBuiltin.statusCode).toBe(200);
    expect(SkillSchema.parse(retitledBuiltin.json()).title).toBe('Builtin skill');
    const removedBuiltinSkill = await inject('DELETE', `/api/admin/skills/${builtinSkill.id}`);
    expect(removedBuiltinSkill.statusCode).toBe(204);
    expect(await countRows('skills')).toBe(0);

    const audits = await harness.db.select().from(auditLog);
    expect(audits.map((audit) => audit.action).sort()).toEqual([
      'agent.delete',
      'agent.update',
      'agent.update',
      'skill.delete',
      'skill.update',
    ]);
    for (const audit of audits) {
      expect(audit).toMatchObject({ actorKind: 'user', actorId: admin.id });
    }
  });

  it('patch rejects slug and system flags', async () => {
    const agent = await insertAgent({ slug: 'java-dev' });
    for (const payload of [{ slug: 'other' }, { builtin: true }, { fallback: false }]) {
      const response = await inject('PATCH', `/api/admin/agents/${agent.id}`, payload);
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      expect(response.json()).toMatchObject({ code: 'VALIDATION' });
    }
    const after = await harness.db.select().from(agents).where(eq(agents.id, agent.id));
    expect(after[0]?.slug).toBe('java-dev');
    expect(after[0]?.builtin).toBe(false);
    expect(await countRows('audit_log')).toBe(0);
  });

  it('unknown skill slug is rejected', async () => {
    const spring = await insertSkill({ slug: 'spring-boot' });
    const agent = await insertAgent({ slug: 'java-dev', stages: ['build'] });
    await bind(agent.id, spring.id);

    const created = await inject('POST', '/api/admin/agents', {
      slug: 'other-dev',
      title: 'Other',
      role: 'Implementer',
      goal: 'x',
      skillSlugs: ['spring-boot', 'missing-skill'],
    });
    expect(created.statusCode).toBe(400);
    expect(created.json()).toMatchObject({
      code: 'VALIDATION',
      details: { unknownSkillSlugs: ['missing-skill'] },
    });
    expect(await countRows('agents')).toBe(1);

    const patched = await inject('PATCH', `/api/admin/agents/${agent.id}`, {
      skillSlugs: ['spring-boot', 'missing-skill'],
    });
    expect(patched.statusCode).toBe(400);
    expect(patched.json()).toMatchObject({
      code: 'VALIDATION',
      details: { unknownSkillSlugs: ['missing-skill'] },
    });
    expect(await countRows('agent_skills')).toBe(1);
    expect(await countRows('audit_log')).toBe(0);
  });

  it('unknown id is not found', async () => {
    const agent = await insertAgent({ slug: 'java-dev' });
    await insertSkill({ slug: 'spring-boot' });
    const unknown = randomUUID();
    const before = {
      agents: await countRows('agents'),
      skills: await countRows('skills'),
      bindings: await countRows('agent_skills'),
      audits: await countRows('audit_log'),
    };

    for (const path of [`/api/admin/agents/${unknown}`, `/api/admin/skills/${unknown}`]) {
      const patched = await inject('PATCH', path, { title: 'x' });
      expect(patched.statusCode, `PATCH ${path}`).toBe(404);
      expect(patched.json()).toMatchObject({ code: 'NOT_FOUND' });
      const deleted = await inject('DELETE', path);
      expect(deleted.statusCode, `DELETE ${path}`).toBe(404);
      expect(deleted.json()).toMatchObject({ code: 'NOT_FOUND' });
    }

    const malformed: ReadonlyArray<{ method: Method; url: string; payload?: Record<string, unknown> }> = [
      { method: 'PATCH', url: '/api/admin/agents/not-a-uuid', payload: { title: 'x' } },
      { method: 'DELETE', url: '/api/admin/skills/not-a-uuid' },
      { method: 'DELETE', url: `/api/admin/agents/${agent.id}/skills/Not_A_Slug` },
    ];
    for (const request of malformed) {
      const response = await inject(request.method, request.url, request.payload);
      expect(response.statusCode, `${request.method} ${request.url}`).toBe(400);
      expect(response.json()).toMatchObject({ code: 'VALIDATION' });
    }

    expect(await countRows('agents')).toBe(before.agents);
    expect(await countRows('skills')).toBe(before.skills);
    expect(await countRows('agent_skills')).toBe(before.bindings);
    expect(await countRows('audit_log')).toBe(before.audits);
    expect(before.bindings).toBe(0);
    expect(before.audits).toBe(0);
  });

  it('limits', async () => {
    const tooManySlugs = Array.from({ length: 21 }, (_, index) => `slug-${index}`);
    const fieldCases: ReadonlyArray<{ url: string; payload: Record<string, unknown> }> = [
      {
        url: '/api/admin/agents',
        payload: { slug: 'role-missing', title: 'T', goal: 'x' },
      },
      {
        url: '/api/admin/agents',
        payload: { slug: 'role-long', title: 'T', role: 'r'.repeat(121), goal: 'x' },
      },
      { url: '/api/admin/agents', payload: { slug: 'goal-long', title: 'T', role: 'Tester', goal: 'x'.repeat(8001) } },
      {
        url: '/api/admin/agents',
        payload: { slug: 'description-long', title: 'T', role: 'Tester', goal: 'x', description: 'x'.repeat(501) },
      },
      { url: '/api/admin/skills', payload: { slug: 'body-long', title: 'T', body: 'x'.repeat(8193) } },
      {
        url: '/api/admin/skills',
        payload: { slug: 'skill-description-long', title: 'T', description: 'x'.repeat(201), body: 'x' },
      },
      {
        url: '/api/admin/agents',
        payload: { slug: 'slugs-long', title: 'T', role: 'Tester', goal: 'x', skillSlugs: tooManySlugs },
      },
      {
        url: '/api/admin/agents',
        payload: { slug: 'slugs-duplicate', title: 'T', role: 'Tester', goal: 'x', skillSlugs: ['react-19', 'react-19'] },
      },
    ];
    for (const field of fieldCases) {
      const response = await inject('POST', field.url, field.payload);
      expect(response.statusCode, JSON.stringify(field.payload.slug)).toBe(400);
      expect(response.json()).toMatchObject({ code: 'VALIDATION' });
    }
    expect(await countRows('agents')).toBe(0);
    expect(await countRows('skills')).toBe(0);
    expect(await countRows('agent_skills')).toBe(0);

    const six = [];
    for (let index = 0; index < 6; index += 1) {
      six.push(await insertSkill({ slug: `s${index}`, body: 'x'.repeat(8192) }));
    }
    const seventh = await insertSkill({ slug: 's6', body: 'x'.repeat(8192) });
    const tooBig = await inject('POST', '/api/admin/agents', {
      slug: 'too-big',
      title: 'T',
      role: 'Tester',
      goal: 'x',
      skillSlugs: [...six.map((skill) => skill.slug), seventh.slug],
    });
    expect(tooBig.statusCode).toBe(400);
    expect(tooBig.json()).toMatchObject({ code: 'VALIDATION' });
    expect(await countRows('agents')).toBe(0);
    expect(await countRows('agent_skills')).toBe(0);

    const sumSkills = [];
    for (let index = 0; index < 9; index += 1) {
      sumSkills.push(await insertSkill({ slug: `sum-${index}`, body: 'x'.repeat(5000) }));
    }
    const grow = await insertSkill({ slug: 'grow', body: 'x'.repeat(4000) });
    const bound = await insertAgent({ slug: 'bound', stages: ['build'], enabled: false });
    for (const skill of [...sumSkills, grow]) await bind(bound.id, skill.id);
    const grown = await inject('PATCH', `/api/admin/skills/${grow.id}`, { body: 'x'.repeat(8192) });
    expect(grown.statusCode).toBe(400);
    expect(grown.json()).toMatchObject({ code: 'VALIDATION' });
    const growRows = await harness.db.select().from(skills).where(eq(skills.id, grow.id));
    expect(growRows[0]?.body).toBe('x'.repeat(4000));
    expect(await countRows('audit_log')).toBe(0);

    const boundary = await inject('POST', '/api/admin/agents', {
      slug: 'boundary',
      title: 'Boundary',
      role: 'Tester',
      goal: 'x',
      skillSlugs: six.map((skill) => skill.slug),
    });
    expect(boundary.statusCode).toBe(201);
    const boundaryAgent = AgentSchema.parse(boundary.json());
    const boundaryBindings = await harness.db
      .select()
      .from(agentSkills)
      .where(eq(agentSkills.agentId, boundaryAgent.id));
    expect(boundaryBindings).toHaveLength(6);
    const createAudits = await auditsFor('agent.create');
    expect(createAudits).toHaveLength(1);
    expect(createAudits[0]).toMatchObject({
      action: 'agent.create',
      target: 'boundary',
      actorKind: 'user',
      actorId: admin.id,
    });
    expect(createAudits[0]?.meta).toBeNull();
  });

  it('catalogue pagination', async () => {
    const spring = await insertSkill({ slug: 'spring-boot' });
    const typescript = await insertSkill({ slug: 'typescript-strict' });
    await insertSkill({ slug: 'alpha' });
    await insertSkill({ slug: 'beta' });
    await insertSkill({ slug: 'gamma' });

    const agentRows = await harness.db
      .insert(agents)
      .values(
        Array.from({ length: 50 }, (_, index) => ({
          slug: `agent-${String(index).padStart(2, '0')}`,
          title: `Agent ${index}`,
          role: 'Tester',
          goal: 'x',
          sortOrder: 10,
          enabled: index !== 0,
        })),
      )
      .returning();
    const first = agentRows.find((row) => row.slug === 'agent-00');
    if (!first) throw new Error('agent-00 fixture missing');
    await bind(first.id, spring.id);
    await bind(first.id, typescript.id);
    await insertAgent({ slug: 'a-high', sortOrder: 20 });

    const firstPage = await inject('GET', '/api/admin/agents?limit=50');
    expect(firstPage.statusCode).toBe(200);
    const firstList = AgentListSchema.parse(firstPage.json());
    expect(firstList.items).toHaveLength(50);
    expect(firstList.items[0]?.slug).toBe('agent-00');
    expect(firstList.items[0]?.enabled).toBe(false);
    expect(firstList.items[49]?.slug).toBe('agent-49');
    expect(firstList.nextCursor).toEqual(expect.any(String));
    expect([...(firstList.items[0]?.skillSlugs ?? [])].sort()).toEqual(['spring-boot', 'typescript-strict']);

    const secondPage = await inject(
      'GET',
      `/api/admin/agents?limit=50&cursor=${encodeURIComponent(firstList.nextCursor ?? '')}`,
    );
    const secondList = AgentListSchema.parse(secondPage.json());
    expect(secondList.items.map((item) => item.slug)).toEqual(['a-high']);
    expect(secondList.nextCursor).toBeNull();

    const defaultPage = await inject('GET', '/api/admin/agents');
    const defaultList = AgentListSchema.parse(defaultPage.json());
    expect(defaultList.items).toHaveLength(50);
    expect(defaultList.nextCursor).not.toBeNull();

    for (const url of [
      '/api/admin/agents?limit=0',
      '/api/admin/agents?limit=51',
      '/api/admin/agents?cursor=not-a-cursor',
    ]) {
      const response = await inject('GET', url);
      expect(response.statusCode, url).toBe(400);
      expect(response.json()).toMatchObject({ code: 'VALIDATION' });
    }

    const firstSkillsPage = await inject('GET', '/api/admin/skills?limit=4');
    const firstSkillList = SkillListSchema.parse(firstSkillsPage.json());
    expect(firstSkillList.items.map((item) => item.slug)).toEqual([
      'alpha',
      'beta',
      'gamma',
      'spring-boot',
    ]);
    expect(firstSkillList.nextCursor).not.toBeNull();

    const secondSkillsPage = await inject(
      'GET',
      `/api/admin/skills?limit=4&cursor=${encodeURIComponent(firstSkillList.nextCursor ?? '')}`,
    );
    const secondSkillList = SkillListSchema.parse(secondSkillsPage.json());
    expect(secondSkillList.items.map((item) => item.slug)).toEqual(['typescript-strict']);
    expect(secondSkillList.nextCursor).toBeNull();
  });

  it('counts runs from jobs whose payload records the agent slug', async () => {
    await insertAgent({ slug: 'java-dev' });
    await insertAgent({ slug: 'react-dev' });
    const workspace = await seedWorkspace(harness.db, 'runs', 'Runs');
    const [project] = await harness.db
      .insert(projects)
      .values({ key: 'runs', name: 'Runs', createdBy: admin.id, workspaceId: workspace.id })
      .returning();
    if (!project) throw new Error('runs project fixture missing');
    const [intent] = await harness.db
      .insert(intents)
      .values({ projectId: project.id, title: 'Runs', statement: 'Count agent runs', createdBy: admin.id })
      .returning();
    if (!intent) throw new Error('runs intent fixture missing');
    await harness.db.insert(jobs).values([
      { intentId: intent.id, runtime: 'test', payload: { agent: { slug: 'java-dev', title: 'Java dev' } } },
      { intentId: intent.id, runtime: 'test', payload: { agent: { slug: 'java-dev', title: 'Java dev' } } },
      { intentId: intent.id, runtime: 'test', payload: { agent: { slug: 'react-dev', title: 'React dev' } } },
      { intentId: intent.id, runtime: 'test', payload: { kind: 'build' } },
    ]);

    const list = AgentListSchema.parse((await inject('GET', '/api/admin/agents')).json());
    expect(list.items.find((item) => item.slug === 'java-dev')?.runs).toBe(2);
    expect(list.items.find((item) => item.slug === 'react-dev')?.runs).toBe(1);
  });

  it('detach skill', async () => {
    const agent = await insertAgent({ slug: 'java-dev', stages: ['build'] });
    const skill = await insertSkill({ slug: 'spring-boot' });
    await bind(agent.id, skill.id);

    const detached = await inject('DELETE', `/api/admin/agents/${agent.id}/skills/spring-boot`);
    expect(detached.statusCode).toBe(204);
    expect(detached.body).toBe('');
    expect(await countRows('agent_skills')).toBe(0);

    const repeated = await inject('DELETE', `/api/admin/agents/${agent.id}/skills/spring-boot`);
    expect(repeated.statusCode).toBe(204);
    expect(await countRows('agent_skills')).toBe(0);

    const detachedAudits = await auditsFor('agent.update');
    expect(detachedAudits).toHaveLength(1);
    expect(detachedAudits[0]).toMatchObject({
      actorKind: 'user',
      actorId: admin.id,
      action: 'agent.update',
      target: 'java-dev',
    });
    expect(detachedAudits[0]?.meta).toEqual({ fields: ['skillSlugs'], detached: 'spring-boot' });

    const missing = await inject('DELETE', `/api/admin/agents/${agent.id}/skills/never-bound`);
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'NOT_FOUND' });
    const unknownAgent = await inject(
      'DELETE',
      `/api/admin/agents/${randomUUID()}/skills/spring-boot`,
    );
    expect(unknownAgent.statusCode).toBe(404);
    expect(unknownAgent.json()).toMatchObject({ code: 'NOT_FOUND' });

    expect(await countRows('agent_skills')).toBe(0);
    expect(await auditsFor('agent.update')).toHaveLength(1);
  });
});
