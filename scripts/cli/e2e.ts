import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  createHarness,
  provisionTestUser,
  resetDatabase,
  seedProject,
  sha256,
  type Harness,
} from '../../apps/api/test/harness.js';
import { startMockOidc, type MockIdentity } from '../../apps/api/test/mock-oidc.js';
import { openMigrationDatabase, runMigrations } from '../../apps/api/src/db/migrate.js';
import { writeArtifact } from '../../apps/api/src/intents/artifacts.js';
import {
  decisions,
  dodRows,
  escalations,
  findings,
  intentMessages,
  jobs,
  notifications,
  projectRunners,
  requirements,
  runners,
  specs,
  stages,
  verdicts,
} from '../../apps/api/src/db/schema.js';

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} is required`);
  return value;
};

const databaseUrl = required('TEST_DATABASE_URL');
const binary = required('E2E_BIN');
const work = required('E2E_WORK');
const evidencePath = process.env.E2E_EVIDENCE;

if (work.includes(' ')) throw new Error(`E2E_WORK must not contain spaces: ${work}`);
if (!binary.startsWith('/')) throw new Error(`E2E_BIN must be absolute: ${binary}`);

const identity: MockIdentity = {
  sub: 'cli-e2e-subject',
  email: 'cli-e2e@example.com',
  name: 'CLI E2E',
  groups: [],
};
const home = join(work, 'home');
const evidence: string[] = [];
const conversations: string[] = [];

const note = (line: string): void => {
  evidence.push(line);
  console.log(line);
};

if (evidencePath !== undefined) {
  mkdirSync(dirname(evidencePath), { recursive: true });
  writeFileSync(
    evidencePath,
    `# CLI e2e evidence\n\nProduced by \`scripts/cli-e2e.sh\` on ${new Date().toISOString()}.\n\n`,
  );
}

const record = (line: string): void => {
  note(line);
  if (evidencePath !== undefined) appendFileSync(evidencePath, `${line}\n`);
};

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`assertion failed: ${message}`);
}

interface CliResult {
  readonly args: readonly string[];
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const runCli = (args: readonly string[], stdin?: string): Promise<CliResult> =>
  new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: home,
      INTENTRA_CONFIG: join(work, 'absent-daemon-config.toml'),
      NO_COLOR: '1',
    };
    delete env.INTENTRA_SERVER;
    delete env.INTENTRA_TOKEN;
    const child = spawn(binary, args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      const result = {
        args,
        code,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
      };
      conversations.push(result.stdout, result.stderr);
      resolve(result);
    });
    if (stdin !== undefined) child.stdin.write(stdin);
    child.stdin.end();
  });

const parse = <T>(result: CliResult): T => {
  try {
    return JSON.parse(result.stdout.trim()) as T;
  } catch (error: unknown) {
    throw new Error(
      `${result.args.join(' ')} did not print JSON: ${String(error)}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
    );
  }
};

const expectOk = (result: CliResult): void => {
  if (result.code !== 0) {
    throw new Error(
      `${result.args.join(' ')} exited ${String(result.code)}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
    );
  }
  record(`- PASS ${result.args.join(' ')} -> exit 0`);
};

interface Me {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}
interface Status {
  readonly server: string;
  readonly email: string;
  readonly expiresAt: string | null;
}
interface Project {
  readonly id: string;
  readonly key: string;
}
interface CreatedIntent {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly projectId: string;
}
interface IntentDetail {
  readonly intent: CreatedIntent;
  readonly openEscalations: readonly {
    readonly id: string;
    readonly question: string;
    readonly options: readonly { readonly id: string; readonly label: string }[];
  }[];
}
interface SpecBundle {
  readonly spec: { readonly bodyMd: string; readonly status: string };
  readonly requirements: readonly { readonly acId: string }[];
  readonly dodRows: readonly { readonly status: string }[];
}
interface Finding {
  readonly id: string;
  readonly class: string;
  readonly severity: string;
  readonly acId: string | null;
  readonly status: string;
}
interface Plan {
  readonly tasks: readonly { readonly id: string; readonly acceptance: readonly string[] }[];
}
interface Evidence {
  readonly decisions: readonly { readonly answer: string }[];
  readonly findings: readonly Finding[];
  readonly verdicts: readonly { readonly decision: string }[];
  readonly stages: readonly { readonly kind: string }[];
  readonly jobs: readonly { readonly status: string }[];
  readonly metrics: { readonly findingsByClass: Record<string, number> };
  readonly acceptance: {
    readonly requirements: readonly { readonly acId: string }[];
    readonly dodRows: readonly { readonly status: string }[];
  } | null;
}
interface RunnerSummary {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}
interface Today {
  readonly project: { readonly key: string } | null;
  readonly requiresYou: {
    readonly escalations: readonly { readonly id: string }[];
    readonly awaitingAcceptance: readonly { readonly id: string }[];
  };
  readonly inMotion: readonly { readonly id: string }[];
}
interface SearchResponse {
  readonly intents: readonly { readonly id: string }[];
}
interface Notification {
  readonly id: string;
  readonly title: string;
}
interface MemorySearch {
  readonly items: readonly { readonly id: string; readonly kind: string; readonly text: string }[];
  readonly degraded: boolean;
}

const seedLifecycle = async (
  harness: Harness,
  input: { intentId: string; projectId: string; ownerId: string },
): Promise<string> => {
  const bodyMd =
    '# Proof intent\n\n## Acceptance criteria\n\n- AC-1 The CLI reads the specification.\n- AC-2 The CLI reads the plan.\n';
  await harness.pool.query('UPDATE intents SET status = $1 WHERE id = $2', ['awaiting_acceptance', input.intentId]);
  const [spec] = await harness.db
    .insert(specs)
    .values({
      intentId: input.intentId,
      version: 1,
      bodyMd,
      status: 'approved',
      sha256: sha256(bodyMd),
    })
    .returning();
  if (!spec) throw new Error('spec insert returned no row');
  const requirementRows = await harness.db
    .insert(requirements)
    .values([
      { specId: spec.id, acId: 'AC-1', text: 'The CLI reads the specification.', kind: 'functional', status: 'open' },
      { specId: spec.id, acId: 'AC-2', text: 'The CLI reads the plan.', kind: 'functional', status: 'open' },
    ])
    .returning();
  if (requirementRows.length !== 2) throw new Error('requirement insert returned the wrong row count');
  const [first, second] = requirementRows;
  if (!first || !second) throw new Error('requirement insert returned no row');
  await harness.db.insert(dodRows).values([
    { requirementId: first.id, testRef: 'scripts/cli-e2e.sh', probe: 'intentra intents spec', status: 'pass' },
    { requirementId: first.id, testRef: 'scripts/cli-e2e.sh', probe: 'intentra intents findings', status: 'pending' },
    { requirementId: second.id, testRef: 'scripts/cli-e2e.sh', probe: 'intentra intents plan', status: 'pass' },
  ]);
  await harness.db.insert(decisions).values({
    projectId: input.projectId,
    intentId: input.intentId,
    question: 'Which store keeps the evidence?',
    answer: 'Postgres',
    authorKind: 'user',
    authorId: input.ownerId,
    status: 'accepted',
  });
  const [stage] = await harness.db
    .insert(stages)
    .values({
      intentId: input.intentId,
      kind: 'spec',
      status: 'succeeded',
      attempt: 1,
      startedAt: new Date(Date.now() - 60_000),
      finishedAt: new Date(Date.now() - 30_000),
    })
    .returning();
  if (!stage) throw new Error('stage insert returned no row');
  const [job] = await harness.db
    .insert(jobs)
    .values({
      intentId: input.intentId,
      stageId: stage.id,
      runtime: 'test',
      status: 'succeeded',
      attempt: 1,
      startedAt: new Date(Date.now() - 60_000),
      finishedAt: new Date(Date.now() - 30_000),
      payload: {},
    })
    .returning();
  if (!job) throw new Error('job insert returned no row');
  await harness.db.insert(intentMessages).values({
    intentId: input.intentId,
    role: 'user',
    body: 'Please keep the API stable',
    authorUserId: input.ownerId,
  });
  await harness.db.insert(findings).values({
    intentId: input.intentId,
    jobId: job.id,
    role: 'spec-critic',
    acId: 'AC-1',
    class: 'missing-evidence',
    severity: 'nit',
    requirement: 'Name the proof the CLI reads the specification.',
    status: 'closed',
    round: 1,
  });
  await harness.db.insert(verdicts).values({
    jobId: job.id,
    role: 'spec-critic',
    decision: 'approve',
    artifactSha256: 'a'.repeat(64),
    round: 1,
  });
  await writeArtifact(harness.db, {
    intentId: input.intentId,
    kind: 'plan',
    jobId: job.id,
    meta: {
      tasks: [
        {
          id: 'task-1',
          title: 'Read the specification and the plan',
          spec: 'The CLI reads the specification and the plan.',
          dependsOn: [],
          paths: ['scripts/cli/e2e.ts'],
          acceptance: ['AC-1', 'AC-2'],
          reviewLens: 'code-reviewer',
        },
      ],
    },
  });
  const [escalation] = await harness.db
    .insert(escalations)
    .values({
      intentId: input.intentId,
      stage: 'spec',
      question: 'Which store keeps the evidence?',
      context: 'The e2e needs a recorded decision.',
      options: [
        { id: 'a', label: 'Option A' },
        { id: 'b', label: 'Option B' },
      ],
      defaultOption: 'a',
      status: 'open',
    })
    .returning();
  if (!escalation) throw new Error('escalation insert returned no row');
  return escalation.id;
};

const run = async (harness: Harness): Promise<void> => {
  await resetDatabase(harness.db);
  const user = await provisionTestUser(harness.db, {
    subject: identity.sub,
    email: identity.email,
    name: identity.name,
    groups: identity.groups,
  });
  const project = await seedProject(harness.db, user.id, 'e2e');
  const address = await harness.app.listen({ host: '127.0.0.1', port: 0 });
  const base = address.replace(/\/$/, '');
  record(`- the real Fastify app listens on ${base} with the test database`);

  const login = await runCli(['auth', 'login', '--server', base]);
  expectOk(login);
  const loginBody = parse<{ server: string; email: string; expiresAt: string }>(login);
  check(loginBody.server === base, `login stores ${loginBody.server}`);
  check(loginBody.email === identity.email, `login reports ${loginBody.email}`);
  check(Date.parse(loginBody.expiresAt) > Date.now() + 13 * 24 * 60 * 60 * 1000, 'the session outlives 13 days');
  check(login.stderr.includes('ABCD-EFGH'), 'login prints the IdP user code');
  check(login.stderr.includes('/verify'), 'login prints the verification URI');
  const tokenFile = join(home, '.intentra', 'cli.json');
  const mode = statSync(tokenFile).mode & 0o777;
  check(mode === 0o600, `the token file is mode 0600, got 0o${mode.toString(8)}`);
  const stored = JSON.parse(readFileSync(tokenFile, 'utf8')) as {
    current: string | null;
    hosts: Record<string, { token: string }>;
  };
  const token = stored.hosts[base]?.token ?? '';
  check(token.length > 0 && stored.current === base, 'cli.json stores the current host token');
  check(!conversations.some((line) => line.includes(token)), 'login never prints the token');

  const whoami = await runCli(['whoami', '--output', 'json']);
  expectOk(whoami);
  const me = parse<Me>(whoami);
  check(me.email === identity.email && me.name === identity.name, `whoami reports ${me.email}`);
  check(me.id === user.id, `whoami reports the provisioned user ${me.id}`);

  const status = await runCli(['auth', 'status', '--output', 'json']);
  expectOk(status);
  const authStatus = parse<Status>(status);
  check(authStatus.server === base && authStatus.email === identity.email, 'auth status reads the server and the user');
  check(authStatus.expiresAt !== null, 'auth status prints the stored expiry');

  const projects = await runCli(['projects', 'list', '--output', 'json']);
  expectOk(projects);
  const projectRows = parse<Project[]>(projects);
  check(projectRows.some((row) => row.key === 'e2e' && row.id === project.id), 'projects list contains e2e');

  const use = await runCli(['use', 'e2e', '--output', 'json']);
  expectOk(use);
  check(parse<{ project: string }>(use).project === 'e2e', 'use selects e2e');
  const context = await runCli(['context', '--output', 'json']);
  expectOk(context);
  check(parse<{ project: string | null }>(context).project === 'e2e', 'context reads the active project back');

  const create = await runCli([
    'intents',
    'create',
    '--title',
    'Proof intent',
    '--statement',
    'The CLI reads the specification, the plan and the evidence.',
    '--output',
    'json',
  ]);
  expectOk(create);
  const target = parse<CreatedIntent>(create);
  check(target.status === 'draft' && target.projectId === project.id, `intents create returned ${target.status}`);
  const createRework = await runCli([
    'intents',
    'create',
    '--title',
    'Rework intent',
    '--statement',
    'The CLI reworks this intent.',
    '--output',
    'json',
  ]);
  expectOk(createRework);
  const reworkTarget = parse<CreatedIntent>(createRework);

  const escalationId = await seedLifecycle(harness, {
    intentId: target.id,
    projectId: project.id,
    ownerId: user.id,
  });
  await harness.pool.query('UPDATE intents SET status = $1 WHERE id = $2', [
    'awaiting_acceptance',
    reworkTarget.id,
  ]);
  const [runner] = await harness.db
    .insert(runners)
    .values({
      name: 'e2e-runner',
      ownerUserId: user.id,
      tokenHash: sha256('e2e-runner-token'),
      os: 'linux',
      arch: 'x64',
      version: '0.4.0',
      capabilities: [],
      adapters: [],
      status: 'online',
      lastSeenAt: new Date(),
    })
    .returning();
  if (!runner) throw new Error('runner insert returned no row');
  await harness.db.insert(projectRunners).values({ projectId: project.id, runnerId: runner.id });
  const [firstNotification] = await harness.db
    .insert(notifications)
    .values({
      userId: user.id,
      projectId: project.id,
      kind: 'gate_failed',
      sourceId: target.id,
      intentId: target.id,
      title: 'Gate failed on the proof',
    })
    .returning();
  const [secondNotification] = await harness.db
    .insert(notifications)
    .values({
      userId: user.id,
      projectId: project.id,
      kind: 'acceptance',
      sourceId: reworkTarget.id,
      intentId: reworkTarget.id,
      title: 'Intent awaits acceptance',
    })
    .returning();
  if (!firstNotification || !secondNotification) throw new Error('notification insert returned no row');

  const today = await runCli(['today', '--output', 'json']);
  expectOk(today);
  const board = parse<Today>(today);
  check(board.project?.key === 'e2e', 'today is scoped to e2e');
  check(board.requiresYou.escalations.some((row) => row.id === escalationId), 'today lists the open escalation');
  check(
    board.requiresYou.awaitingAcceptance.some((row) => row.id === target.id),
    'today lists the intent awaiting acceptance',
  );

  const list = await runCli(['intents', 'list', '--output', 'json']);
  expectOk(list);
  const listed = parse<readonly { id: string; status: string; title: string }[]>(list);
  check(
    listed.some((row) => row.id === target.id && row.status === 'awaiting_acceptance'),
    'intents list contains the target',
  );
  check(
    listed.some((row) => row.id === reworkTarget.id && row.title === 'Rework intent'),
    'intents list contains the rework target',
  );

  const show = await runCli(['intents', 'show', target.id, '--output', 'json']);
  expectOk(show);
  const detail = parse<IntentDetail>(show);
  check(detail.intent.id === target.id, 'intents show prints the intent');
  const open = detail.openEscalations.find((row) => row.id === escalationId);
  check(open !== undefined, 'intents show lists the open escalation');
  check(
    open.options.some((option) => option.id === 'a' && option.label === 'Option A'),
    'intents show lists the escalation options',
  );

  const messages = await runCli(['intents', 'messages', target.id, '--output', 'json']);
  expectOk(messages);
  const messageRows = parse<readonly { role: string; body: string }[]>(messages);
  check(
    messageRows.some((row) => row.role === 'user' && row.body === 'Please keep the API stable'),
    'intents messages prints the conversation',
  );

  const answer = await runCli([
    'intents',
    'answer',
    target.id,
    '--escalation',
    escalationId,
    '--option',
    'a',
    '--output',
    'json',
  ]);
  expectOk(answer);
  const answered = parse<{ escalation: { status: string; answerOption: string }; decision: { answer: string } }>(
    answer,
  );
  check(
    answered.escalation.status === 'answered' && answered.escalation.answerOption === 'a',
    'intents answer records option a',
  );
  check(answered.decision.answer === 'Option A', `intents answer records ${answered.decision.answer}`);

  const spec = await runCli(['intents', 'spec', target.id, '--output', 'json']);
  expectOk(spec);
  const bundle = parse<SpecBundle>(spec);
  check(bundle.spec.status === 'approved' && bundle.spec.bodyMd.includes('AC-1'), 'intents spec prints the agreed spec');
  check(
    bundle.requirements.length === 2 && bundle.dodRows.length === 3,
    'intents spec prints the requirements and DoD rows',
  );

  const findingsResult = await runCli(['intents', 'findings', target.id, '--output', 'json']);
  expectOk(findingsResult);
  const findingRows = parse<readonly Finding[]>(findingsResult);
  check(
    findingRows.some((row) => row.acId === 'AC-1' && row.class === 'missing-evidence' && row.status === 'closed'),
    'intents findings prints the review finding',
  );

  const plan = await runCli(['intents', 'plan', target.id, '--output', 'json']);
  expectOk(plan);
  const planBody = parse<Plan>(plan);
  check(
    planBody.tasks.length === 1 && planBody.tasks[0]?.acceptance.includes('AC-2') === true,
    'intents plan prints the task',
  );

  const evidenceResult = await runCli(['intents', 'evidence', target.id, '--output', 'json']);
  expectOk(evidenceResult);
  const evidenceBody = parse<Evidence>(evidenceResult);
  check(evidenceBody.decisions.some((row) => row.answer === 'Option A'), 'intents evidence prints the decision');
  check(
    evidenceBody.findings.length === 1 && evidenceBody.verdicts.length === 1,
    'intents evidence prints findings and verdicts',
  );
  check(evidenceBody.stages.length >= 1 && evidenceBody.jobs.length >= 1, 'intents evidence prints stages and jobs');
  check(
    evidenceBody.metrics.findingsByClass['missing-evidence'] === 1,
    'intents evidence counts findings by class',
  );
  check(
    evidenceBody.acceptance !== null && evidenceBody.acceptance.requirements.length === 2,
    'intents evidence prints the acceptance summary',
  );

  const runnersList = await runCli(['runners', 'list', '--output', 'json']);
  expectOk(runnersList);
  const runnerRows = parse<readonly RunnerSummary[]>(runnersList);
  check(
    runnerRows.some((row) => row.id === runner.id && row.name === 'e2e-runner' && row.status === 'online'),
    'runners list contains the project runner',
  );

  const search = await runCli(['search', 'Proof', '--output', 'json']);
  expectOk(search);
  check(parse<SearchResponse>(search).intents.some((row) => row.id === target.id), 'search finds the intent');

  const notificationsList = await runCli(['notifications', 'list', '--output', 'json']);
  expectOk(notificationsList);
  const notificationRows = parse<readonly Notification[]>(notificationsList);
  check(notificationRows.length === 2, `notifications list returns 2, got ${notificationRows.length}`);
  check(
    notificationRows.some((row) => row.title === 'Gate failed on the proof') &&
      notificationRows.some((row) => row.title === 'Intent awaits acceptance'),
    'notifications list prints both rows',
  );
  const unreadBefore = await runCli(['notifications', 'unread-count', '--output', 'json']);
  expectOk(unreadBefore);
  check(parse<{ count: number }>(unreadBefore).count === 2, 'notifications unread-count starts at 2');
  const read = await runCli(['notifications', 'read', firstNotification.id, '--output', 'json']);
  expectOk(read);
  check(parse<{ unreadCount: number }>(read).unreadCount === 1, 'notifications read leaves one unread');
  const readAll = await runCli(['notifications', 'read-all', '--output', 'json']);
  expectOk(readAll);
  const readAllBody = parse<{ updated: number; unreadCount: number }>(readAll);
  check(readAllBody.updated === 1 && readAllBody.unreadCount === 0, 'notifications read-all clears the last unread');

  const memory = await runCli(['memory', 'search', 'Proof', '--output', 'json']);
  expectOk(memory);
  const memoryBody = parse<MemorySearch>(memory);
  check(memoryBody.degraded === true, 'memory search reports the Postgres fallback');
  check(memoryBody.items.some((item) => item.kind === 'intent'), 'memory search falls back to the intent rows');

  const accepted = await runCli(['intents', 'accept', target.id, '--yes', '--output', 'json']);
  expectOk(accepted);
  check(parse<CreatedIntent>(accepted).status === 'accepted', 'intents accept moves the intent to accepted');

  const reworked = await runCli([
    'intents',
    'rework',
    reworkTarget.id,
    '--reason',
    'The proof needs another build',
    '--target',
    'build',
    '--output',
    'json',
  ]);
  expectOk(reworked);
  check(parse<CreatedIntent>(reworked).status === 'building', 'intents rework moves the intent to building');

  const after = await runCli(['today', '--output', 'json']);
  expectOk(after);
  const afterBoard = parse<Today>(after);
  check(afterBoard.requiresYou.escalations.length === 0, 'today drops the answered escalation');
  check(afterBoard.inMotion.some((row) => row.id === reworkTarget.id), 'today lists the reworked intent in motion');

  const logout = await runCli(['auth', 'logout', '--output', 'json']);
  expectOk(logout);
  check(parse<{ loggedOut: boolean }>(logout).loggedOut === true, 'auth logout reports the revocation');
  const afterLogout = JSON.parse(readFileSync(tokenFile, 'utf8')) as {
    current?: string | null;
    hosts: Record<string, unknown>;
  };
  check(Object.keys(afterLogout.hosts).length === 0, 'auth logout removes the stored host');
  check(afterLogout.current === null || afterLogout.current === undefined, 'auth logout clears the current host');
  check(!JSON.stringify(afterLogout).includes(token), 'auth logout removes the token from cli.json');
  check((statSync(tokenFile).mode & 0o777) === 0o600, 'cli.json stays mode 0600 after logout');
  const stale = await runCli(['whoami', '--server', base, '--output', 'json']);
  check(stale.code === 4, `whoami after logout exits 4, got ${String(stale.code)}`);
  record('- PASS whoami after logout -> exit 4');
  check(!conversations.some((line) => line.includes(token)), 'the evidence never contains the token');
  record('- PASS no secret appears in the command output');
};

const main = async (): Promise<void> => {
  await rm(home, { recursive: true, force: true });
  mkdirSync(home, { recursive: true });
  const migration = openMigrationDatabase(databaseUrl);
  try {
    await runMigrations(migration.db);
  } finally {
    await migration.pool.end();
  }
  const oidc = await startMockOidc(identity);
  oidc.setDeviceState('approved');
  const harness = await createHarness(
    {
      AUTH_MODE: 'oidc',
      OIDC_ISSUER: oidc.issuer,
      OIDC_CLIENT_ID: oidc.clientId,
      OIDC_CLIENT_SECRET: oidc.clientSecret,
      OIDC_REDIRECT_URI: oidc.redirectUri,
      FALKORDB_URL: 'redis://127.0.0.1:1',
      QDRANT_URL: 'http://127.0.0.1:1',
      OLLAMA_URL: 'http://127.0.0.1:1',
    },
    {},
  );
  record(`- e2e driver on ${process.platform}-${process.arch} against ${databaseUrl}`);
  try {
    await run(harness);
  } finally {
    await harness.close().catch(() => undefined);
    await oidc.close();
  }
  record('- PASS the CLI e2e completed against the real API');
  console.log('cli e2e: all checks passed');
};

main().catch((error: unknown) => {
  console.error(`cli e2e: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
