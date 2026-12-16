import type { WorkView } from "@intentra/contracts"
import type {
  Agent,
  Plan,
  PlanTask,
  Runner,
  RunnerDetail,
  RunnerSummary,
  Skill,
  WorkflowList,
  WorkflowStage,
} from "../api/types"

export const userId = "00000000-0000-4000-8000-000000000002"
export const projectId = "00000000-0000-4000-8000-000000000001"
export const intentId = "00000000-0000-4000-8000-000000000003"
export const escalationId = "00000000-0000-4000-8000-000000000004"
export const graceUserId = "00000000-0000-4000-8000-000000000028"

export const user = {
  id: userId,
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
  theme: "dark",
  density: "comfortable" as const,
  timezone: "UTC",
  activeProject: "alpha",
}

export const adminUser = { ...user, isAdmin: true }

export const agentId = "00000000-0000-4000-8000-000000000030"
export const skillId = "00000000-0000-4000-8000-000000000031"

export const agent: Agent = {
  id: agentId,
  slug: "java-dev",
  title: "Java dev",
  role: "Implementer",
  description: "Java service developer",
  goal: "Write Java services",
  stages: ["build"],
  stacks: ["java"],
  skillSlugs: ["spring-boot"],
  enabled: true,
  builtin: false,
  fallback: false,
  runs: 3,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

export const fallbackAgent: Agent = {
  ...agent,
  id: "00000000-0000-4000-8000-000000000032",
  slug: "fallback",
  title: "Fallback",
  role: "Generalist",
  runs: 0,
  builtin: true,
  fallback: true,
}

export const skill: Skill = {
  id: skillId,
  slug: "spring-boot",
  title: "Spring Boot",
  description: "Spring rules",
  body: "Use beans.",
  builtin: false,
  sourceUrl: null,
  sourceUpdatedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

export const reactSkill: Skill = {
  ...skill,
  id: "00000000-0000-4000-8000-000000000033",
  slug: "react-19",
  title: "React 19",
  description: "React rules",
  body: "Use hooks.",
}

export const agentList = { items: [agent], nextCursor: null }

export const skillList = { items: [skill], nextCursor: null }

export const runnerId = "00000000-0000-4000-8000-000000000007"
export const jobId = "00000000-0000-4000-8000-000000000006"
export const isoNow = "2026-01-01T00:00:00.000Z"
export const twoMinutesAgo = (): string => new Date(Date.now() - 120_000).toISOString()

export const project = {
  id: projectId,
  key: "alpha",
  name: "Alpha",
  description: null,
  repoUrl: null,
  defaultBranch: "main",
  workspaceId: "00000000-0000-4000-8000-0000000000aa",
  workspaceKey: "platform",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
  lastActivityAt: "2026-01-01T00:00:00.000Z",
  health: {
    state: "building" as const,
    onlineRunners: 3,
    totalRunners: 3,
    activeJobs: 1,
    failedChecks: 0,
  },
}

export const member = (role: "owner" | "editor" | "viewer") => ({
  userId,
  email: "ada@example.com",
  name: "Ada Lovelace",
  role,
  createdAt: "2026-01-01T00:00:00.000Z",
})

export const escalation = {
  id: escalationId,
  intentId,
  stage: "intake",
  question: "Какую базу использовать?",
  context: "Проект новый, данных нет.",
  options: [
    {
      id: "postgres",
      label: "PostgreSQL",
      meaning: "Реляционная база проекта.",
      reversible: true,
    },
    { id: "sqlite", label: "SQLite", meaning: "Файловая база без сервера.", reversible: false },
  ],
  recommendation: "postgres",
  defaultOption: "postgres",
  expiresAt: null,
  status: "open",
  answerOption: null,
  answerNote: null,
  answeredBy: null,
  answeredAt: null,
  decisionId: null,
}

export const scopeEscalation = {
  id: "00000000-0000-4000-8000-000000000201",
  intentId,
  batchId: "batch-1",
  kind: "scope" as const,
  stage: "intake",
  question: "Какие проекты входят в интент?",
  context: "Область можно уточнить позже.",
  options: [
    {
      id: "alpha-beta",
      label: "alpha и beta",
      projectKeys: ["alpha", "beta"],
      meaning: "Оба проекта пространства.",
    },
    {
      id: "alpha",
      label: "Только alpha",
      projectKeys: ["alpha"],
      meaning: "Минимальная область.",
    },
  ],
  recommendation: "alpha-beta",
  defaultOption: "alpha-beta",
  expiresAt: null,
  status: "open",
  answerOption: null,
  answerNote: null,
  answeredBy: null,
  answeredAt: null,
  decisionId: null,
}

export const decisionEscalation = {
  id: "00000000-0000-4000-8000-000000000202",
  intentId,
  batchId: "batch-1",
  kind: "decision" as const,
  stage: "intake",
  question: "Где хранить историю?",
  context: "Выбор влияет на схему.",
  options: [
    {
      id: "decision-a",
      label: "В основной базе",
      meaning: "Одна база, простые запросы.",
      reversible: true,
    },
    {
      id: "decision-b",
      label: "Отдельный журнал",
      meaning: "Разгрузка основной базы.",
      cost: "Вторая база",
      reversible: false,
    },
  ],
  recommendation: "decision-a",
  defaultOption: "decision-a",
  expiresAt: null,
  status: "open",
  answerOption: null,
  answerNote: null,
  answeredBy: null,
  answeredAt: null,
  decisionId: null,
}

export const intentDetail = {
  intent: {
    id: intentId,
    workspaceId: "00000000-0000-4000-8000-0000000000aa",
    workspaceKey: "platform",
    projectId,
    projects: [
      { id: projectId, key: "alpha", name: "Alpha" },
      { id: "00000000-0000-4000-8000-000000000012", key: "beta", name: "Beta" },
    ],
    title: "Хранить интенты",
    statement: "Нужно хранить интенты и их историю.",
    status: "clarifying",
    priority: "high",
    workflowId: "delivery",
    createdBy: userId,
    createdAt: "2026-01-01T00:00:00.000Z",
    acceptedAt: null,
    pausedAt: null,
  },
  card: {
    objective: "Хранить интенты и историю.",
    users: ["Продуктовая команда"],
    jobs: ["Создать интент"],
    inScope: ["Список интентов"],
    outOfScope: ["Мобильный UI"],
    constraints: [],
    successSignals: ["Интент создаётся"],
    assumptions: [],
    risks: [],
    openQuestions: [],
  },
  participants: [
    {
      userId,
      name: "Ada Lovelace",
      avatarUrl: "/avatars/ada.png",
      role: "owner" as const,
    },
    {
      userId: graceUserId,
      name: "Grace Hopper",
      avatarUrl: null,
      role: "participant" as const,
    },
  ],
  openEscalations: [scopeEscalation, decisionEscalation],
}

const emptyMetrics = {
  durationMs: 60_000,
  humanWaitMs: 0,
  attempts: 0,
  inputTokens: 0,
  outputTokens: 0,
  findingsByClass: {},
  gates: { pass: 0, fail: 0, skipped: 0 },
}

export const emptyEvidence = {
  decisions: [
    {
      id: "00000000-0000-4000-8000-000000000005",
      projectId,
      intentId,
      question: "Какую базу использовать?",
      answer: "PostgreSQL",
      rationale: null,
      alternatives: ["SQLite"],
      status: "accepted",
      supersedesId: null,
      authorKind: "user",
      authorId: userId,
      evidence: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  findings: [],
  verdicts: [],
  stages: [],
  jobs: [],
  gates: [],
  acceptance: null,
  research: null,
  metrics: emptyMetrics,
}

export const buildEvidence = {
  ...emptyEvidence,
  jobs: [
    {
      id: "00000000-0000-4000-8000-000000000006",
      intentId,
      stageId: null,
      runnerId: "00000000-0000-4000-8000-000000000007",
      runtime: "dsh",
      status: "succeeded",
      payload: { kind: "build", taskId: "web-ui" },
      result: {
        branch: "intentra/web-ui",
        commit: "abcdef1234567890",
        link: "https://github.com/acme/repo/pull/1",
        diffSummary: {
          files: 1,
          additions: 12,
          deletions: 3,
          entries: [
            {
              path: "apps/web/src/App.tsx",
              status: "M",
              additions: 12,
              deletions: 3,
              binary: false,
            },
          ],
        },
      },
      leaseUntil: null,
      attempt: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      startedAt: "2026-01-01T00:01:00.000Z",
      finishedAt: "2026-01-01T00:02:00.000Z",
    },
  ],
  stages: [
    {
      id: "00000000-0000-4000-8000-000000000008",
      intentId,
      kind: "build",
      status: "succeeded",
      attempt: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T00:02:00.000Z",
      error: null,
    },
  ],
  gates: [{ criterion: "tests", status: "pass", durationMs: 42_000, exitCode: 0 }],
}

export const specBundle = {
  spec: {
    id: "00000000-0000-4000-8000-000000000009",
    intentId,
    version: 1,
    bodyMd: "# Спека\n\nХранить интенты.",
    status: "approved",
    sha256: "a".repeat(64),
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  requirements: [
    {
      id: "00000000-0000-4000-8000-000000000010",
      specId: "00000000-0000-4000-8000-000000000009",
      acId: "AC-1",
      text: "Интент создаётся и хранится.",
      kind: "functional",
      status: "met",
    },
  ],
  dodRows: [
    {
      id: "00000000-0000-4000-8000-000000000011",
      requirementId: "00000000-0000-4000-8000-000000000010",
      testRef: "src/intents.test.ts",
      probe: "pnpm test",
      status: "pass",
    },
  ],
}

const activeJob = {
  id: jobId,
  intentId,
  intentTitle: "Хранить интенты",
  stage: "build",
  status: "running",
  startedAt: isoNow,
} as const

export const platformWorkspace = { key: "platform", name: "Платформа", role: "owner", projectCount: 2 }

export const designWorkspace = { key: "design", name: "Дизайн-система", role: "editor", projectCount: 3 }

export const alphaContextProject = {
  id: projectId,
  key: "alpha",
  name: "Alpha",
  role: "owner",
  counts: { intents: 1, openIntents: 1, members: 2, runners: 3, openEscalations: 1 },
  lastActivityAt: "2026-01-01T00:00:00.000Z",
  health: {
    state: "building" as const,
    onlineRunners: 3,
    totalRunners: 3,
    activeJobs: 1,
    failedChecks: 0,
  },
}

export const betaContextProject = {
  id: "00000000-0000-4000-8000-000000000012",
  key: "beta",
  name: "Beta",
  role: "editor",
  counts: { intents: 0, openIntents: 0, members: 1, runners: 0, openEscalations: 0 },
  lastActivityAt: "2026-01-01T00:00:00.000Z",
  health: {
    state: "missing_runner" as const,
    onlineRunners: 0,
    totalRunners: 0,
    activeJobs: 0,
    failedChecks: 0,
  },
}

export const meContext = {
  user,
  workspaces: [platformWorkspace, designWorkspace],
  activeWorkspace: platformWorkspace,
  activeProject: { id: projectId, key: "alpha", name: "Alpha", role: "owner" },
  projects: [alphaContextProject, betaContextProject],
}

export const adminMeContext = { ...meContext, user: adminUser }

export const runner: Runner = {
  id: runnerId,
  name: "build-box",
  ownerUserId: userId,
  os: "linux",
  arch: "x64",
  version: "1.4.0",
  capabilities: [],
  adapters: [],
  maxConcurrentJobs: null,
  cpuCores: null,
  cpuLoadPercent: null,
  memoryUsedBytes: null,
  memoryTotalBytes: null,
  status: "online",
  lastSeenAt: twoMinutesAgo(),
  batchPausedAt: null,
  revokedAt: null,
  pinnedVersion: null,
  autoUpdate: true,
  latestVersion: "1.4.0",
  updateAvailable: false,
  lastUpdate: null,
}

export const runnerSummary: RunnerSummary = {
  ...runner,
  ownerName: "Ada Lovelace",
  lastSeenAt: twoMinutesAgo(),
  projectKeys: ["alpha"],
  staleProjectKeys: [],
}

export const runnerList = { items: [runnerSummary], nextCursor: null }

export const runnerSummaryList = { items: [runnerSummary], nextCursor: null }

export const runnerDetail: RunnerDetail = {
  runner,
  ownerName: "Ada Lovelace",
  projectKeys: ["alpha"],
  staleProjectKeys: [],
  activeJobs: [activeJob],
  lastJob: null,
  heartbeat: { lastSeenAt: twoMinutesAgo(), ageMs: 120_000 },
  branch: null,
  commit: null,
  prUrl: null,
  diff: { files: 0, additions: 0, deletions: 0 },
}

export const intentSummary = {
  id: intentId,
  workspaceId: "00000000-0000-4000-8000-0000000000aa",
  workspaceKey: "alpha",
  project: { id: projectId, key: "alpha", name: "Alpha" },
  projects: [{ id: projectId, key: "alpha", name: "Alpha" }],
  title: "Хранить интенты",
  status: "building",
  priority: "normal",
  author: { userId, name: "Ada Lovelace", avatarUrl: null },
  stage: { kind: "build", status: "running" },
  runner: { id: runnerId, name: "build-box" },
  activeSince: isoNow,
  elapsedMs: 120_000,
  findings: { open: 0, blocking: 0 },
  diff: { files: 0, additions: 0, deletions: 0 },
  branch: null,
  commit: null,
  prUrl: null,
  createdAt: isoNow,
  acceptedAt: null,
  pausedAt: null,
}

export const awaitingIntentSummary = {
  ...intentSummary,
  status: "awaiting_acceptance",
  stage: null,
}

export const intentSummaryList = { items: [intentSummary], nextCursor: null }

const weekValues = [1, 0, 0, 1, 0, 1, 0]

export const todayEscalation = { ...escalation, intentTitle: "Хранить интенты" }

export const today = {
  project: { id: projectId, key: "alpha", name: "Alpha", role: "owner" },
  requiresYou: { escalations: [todayEscalation], awaitingAcceptance: [] },
  inMotion: [intentSummary],
  runners: [runnerSummary],
  week: {
    days: weekValues.map((accepted, index) => ({
      date: `2026-01-0${String(index + 1)}`,
      accepted,
    })),
    total: 3,
  },
}

export const todayAwaitingAcceptance = {
  ...today,
  requiresYou: { escalations: [], awaitingAcceptance: [awaitingIntentSummary] },
  inMotion: [],
}

export const registrationToken = {
  token: "reg-token-123",
  expiresAt: "2026-01-02T00:00:00.000Z",
}

export const searchHit = {
  project: {
    id: projectId,
    kind: "project" as const,
    title: "Alpha",
    subtitle: null,
    projectKey: "alpha",
    score: 0.9,
  },
  intent: {
    id: intentId,
    kind: "intent" as const,
    title: "Хранить интенты",
    subtitle: "build",
    projectKey: "alpha",
    score: 0.8,
  },
  runner: {
    id: runnerId,
    kind: "runner" as const,
    title: "build-box",
    subtitle: "linux / x64",
    projectKey: null,
    score: 0.7,
  },
  memory: {
    id: "00000000-0000-4000-8000-000000000013",
    kind: "memory" as const,
    title: "Память проекта",
    subtitle: "решение",
    projectKey: "alpha",
    score: 0.6,
  },
}

export const searchResponse = {
  query: "alp",
  projects: [searchHit.project],
  intents: [searchHit.intent],
  runners: [searchHit.runner],
  memory: [searchHit.memory],
  total: 4,
}

export const intentOverview = {
  intent: intentDetail.intent,
  project: { id: projectId, key: "alpha", name: "Alpha" },
  stages: [
    {
      id: "00000000-0000-4000-8000-000000000008",
      intentId,
      kind: "build",
      status: "succeeded",
      attempt: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T00:02:00.000Z",
      error: null,
    },
  ],
  activeJob: {
    id: jobId,
    intentId,
    intentTitle: "Хранить интенты",
    stage: "build",
    status: "running",
    startedAt: isoNow,
  },
  lastEvent: {
    type: "job.updated",
    at: isoNow,
    id: "00000000-0000-4000-8000-000000000014",
    stage: "build",
    status: "running",
  },
  next: { kind: "review" },
}

export const acceptanceEvidence = {
  ...buildEvidence,
  acceptance: {
    spec: { id: "00000000-0000-4000-8000-000000000009", version: 2 },
    requirements: [
      {
        id: "00000000-0000-4000-8000-000000000010",
        specId: "00000000-0000-4000-8000-000000000009",
        acId: "AC-1",
        text: "Интент создаётся и хранится.",
        kind: "functional",
        status: "met",
      },
      {
        id: "00000000-0000-4000-8000-000000000015",
        specId: "00000000-0000-4000-8000-000000000009",
        acId: "AC-2",
        text: "История интента видна.",
        kind: "functional",
        status: "open",
      },
    ],
    dodRows: [
      {
        id: "00000000-0000-4000-8000-000000000011",
        requirementId: "00000000-0000-4000-8000-000000000010",
        acId: "AC-1",
        testRef: "src/intents.test.ts",
        probe: "pnpm test",
        status: "pass",
      },
      {
        id: "00000000-0000-4000-8000-000000000016",
        requirementId: "00000000-0000-4000-8000-000000000015",
        acId: "AC-2",
        testRef: null,
        probe: null,
        status: "pending",
      },
    ],
    met: 1,
    total: 2,
    projects: [
      {
        projectId,
        projectKey: "alpha",
        projectName: "Alpha",
        state: "passed",
        reason: null,
        tasks: [{ taskId: "web-ui", title: "Web UI", verify: "passed" }],
      },
      {
        projectId: "00000000-0000-4000-8000-000000000012",
        projectKey: "beta",
        projectName: "Beta",
        state: "waiting",
        reason: "verify_pending",
        tasks: [{ taskId: "beta-task", title: "Beta task", verify: "waiting" }],
      },
    ],
  },
}

export const intentMessageList = {
  items: [
    {
      id: "00000000-0000-4000-8000-000000000018",
      intentId,
      role: "user",
      body: "второе сообщение",
      author: {
        userId,
        name: "Ada Lovelace",
        avatarUrl: "/avatars/ada.png",
      },
      createdAt: "2026-01-01T00:02:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000017",
      intentId,
      role: "assistant",
      body: "первое сообщение",
      author: null,
      createdAt: "2026-01-01T00:01:00.000Z",
    },
  ],
  nextCursor: null,
}

export const specVersionList = {
  items: [
    {
      id: "00000000-0000-4000-8000-000000000019",
      intentId,
      version: 2,
      status: "approved",
      sha256: "a".repeat(64),
      createdAt: "2026-01-01T00:00:00.000Z",
      requirements: 1,
      dodRows: 1,
    },
    {
      id: "00000000-0000-4000-8000-000000000020",
      intentId,
      version: 1,
      status: "superseded",
      sha256: "b".repeat(64),
      createdAt: "2025-12-31T00:00:00.000Z",
      requirements: 1,
      dodRows: 1,
    },
  ],
}

export const planWithTasks = {
  tasks: [
    {
      id: "web-ui",
      title: "Web UI",
      projectId,
      spec: "Все экраны §10.",
      dependsOn: [],
      paths: ["apps/web/src"],
      acceptance: ["AC-1"],
      reviewLens: "test-reviewer",
      stack: "typescript",
      workflow: "feature-delivery",
    },
    {
      id: "beta-task",
      title: "Beta task",
      projectId: "00000000-0000-4000-8000-000000000012",
      spec: "Бета-проект.",
      dependsOn: ["web-ui"],
      paths: ["apps/api/src"],
      acceptance: ["AC-2"],
      reviewLens: "test-reviewer",
      stack: "node",
      workflow: "quick-fix",
    },
  ],
}

export const reviewJob = {
  id: "00000000-0000-4000-8000-000000000021",
  intentId,
  stageId: null,
  runnerId: "00000000-0000-4000-8000-000000000007",
  runtime: "dsh",
  status: "succeeded",
  payload: { kind: "review", taskId: "web-ui" },
  result: null,
  leaseUntil: null,
  attempt: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedAt: "2026-01-01T00:00:00.000Z",
  finishedAt: "2026-01-01T00:00:00.000Z",
}

export const verdict = {
  id: "00000000-0000-4000-8000-000000000022",
  jobId: reviewJob.id,
  role: "test-reviewer",
  decision: "changes",
  artifactSha256: "a".repeat(64),
  round: 2,
}

export const finding = {
  id: "00000000-0000-4000-8000-000000000023",
  intentId,
  jobId: reviewJob.id,
  role: "code-reviewer",
  acId: "AC-1",
  class: "missing-evidence",
  severity: "blocking",
  requirement: "Вернуть клавиатурный обработчик",
  evidence: "Кнопка перестала отвечать на пробел.",
  requiredChange: "Вернуть обработчик клавиатуры.",
  status: "open",
  round: 1,
}

export const findingsList = { items: [finding], nextCursor: null }

export const taskEvidence = {
  ...buildEvidence,
  jobs: [...buildEvidence.jobs, reviewJob],
  verdicts: [verdict],
  findings: [finding],
}

export const intentMemory = {
  claims: [
    {
      id: "claim-1",
      projectId: project.id,
      intentId,
      key: "which-store",
      statement: "Intent claim statement",
      probe: { type: "test", spec: "test/memory-read.test.ts" },
      expected: "the probe passes",
      status: "fresh",
      codeRef: { path: "apps/api/src/memory/search.ts", symbol: "search", blobSha: "sha-fresh" },
      verifiedBy: "runner-1",
      verifiedAt: "2026-11-26T10:00:00.000Z",
      commit: "commit-a",
      blobSha: "sha-fresh",
      createdAt: "2026-11-26T10:00:00.000Z",
      updatedAt: "2026-11-26T10:00:00.000Z",
    },
  ],
  decisions: [
    {
      id: "decision-1",
      projectId: project.id,
      intentId,
      question: "Which store?",
      answer: "Postgres cache",
      rationale: null,
      alternatives: [],
      status: "accepted",
      supersedesId: null,
      authorKind: "human",
      authorId: user.id,
      evidence: null,
      createdAt: "2026-11-26T10:00:00.000Z",
    },
  ],
}

const workflowStage = (kind: WorkflowStage["kind"], title: string): WorkflowStage => ({
  id: kind,
  kind,
  title,
})

export const workflowList: WorkflowList = {
  items: [
    {
      id: "delivery",
      title: "Delivery",
      scope: "intent" as const,
      stages: [
        workflowStage("intake", "Intake"),
        workflowStage("spec", "Spec"),
        workflowStage("spec_critic", "Spec review"),
        workflowStage("plan", "Plan"),
        workflowStage("build", "Build"),
        workflowStage("review", "Review"),
        workflowStage("verify", "Verify"),
        workflowStage("accept", "Acceptance"),
      ],
    },
    {
      id: "quick-fix",
      title: "Quick fix",
      scope: "intent" as const,
      stages: [
        workflowStage("intake", "Intake"),
        workflowStage("spec", "Spec"),
        workflowStage("plan", "Plan"),
        workflowStage("build", "Build"),
        workflowStage("review", "Review"),
        workflowStage("verify", "Verify"),
        workflowStage("accept", "Acceptance"),
      ],
    },
    {
      id: "bugfix",
      title: "Bugfix",
      scope: "intent" as const,
      stages: [
        workflowStage("intake", "Intake"),
        workflowStage("reproduce", "Reproduce"),
        workflowStage("spec", "Spec"),
        workflowStage("plan", "Plan"),
        workflowStage("build", "Build"),
        workflowStage("review", "Review"),
        workflowStage("verify", "Verify"),
        workflowStage("accept", "Acceptance"),
      ],
    },
    {
      id: "project-setup",
      title: "Project setup",
      scope: "intent" as const,
      stages: [
        workflowStage("intake", "Intake"),
        workflowStage("research", "Research"),
        workflowStage("spec", "Spec"),
        workflowStage("plan", "Plan"),
        workflowStage("build", "Build"),
        workflowStage("review", "Review"),
        workflowStage("verify", "Verify"),
        workflowStage("accept", "Acceptance"),
      ],
    },
    {
      id: "research",
      title: "Research",
      scope: "intent" as const,
      stages: [
        workflowStage("intake", "Intake"),
        workflowStage("research", "Research"),
        workflowStage("review", "Review"),
        workflowStage("accept", "Acceptance"),
      ],
    },
    {
      id: "feature-delivery",
      title: "Feature delivery",
      scope: "task" as const,
      stages: [workflowStage("build", "Build")],
    },
    {
      id: "quick-fix",
      title: "Quick fix",
      scope: "task" as const,
      stages: [workflowStage("build", "Build")],
    },
    {
      id: "bugfix",
      title: "Bugfix",
      scope: "task" as const,
      stages: [workflowStage("reproduce", "Reproduce"), workflowStage("build", "Build")],
    },
    {
      id: "test-authoring",
      title: "Test authoring",
      scope: "task" as const,
      stages: [workflowStage("tests", "Tests")],
    },
    {
      id: "research",
      title: "Research",
      scope: "task" as const,
      stages: [workflowStage("research", "Research")],
    },
    {
      id: "docs",
      title: "Docs",
      scope: "task" as const,
      stages: [workflowStage("docs", "Docs")],
    },
  ],
}

const planTaskBase: PlanTask = {
  id: "web-ui",
  title: "Web UI",
  spec: "Все экраны §10.",
  dependsOn: [],
  paths: ["apps/web/src"],
  acceptance: ["AC-1"],
  reviewLens: "test-reviewer",
  stack: "typescript",
  workflow: "feature-delivery",
}

const planTask = (overrides: Partial<PlanTask> & Pick<PlanTask, "id" | "title">): PlanTask => ({
  ...planTaskBase,
  ...overrides,
})

export const mixedWorkflowPlan: Plan = {
  tasks: [
    planTask({ id: "bug-1", title: "Исправить ошибку", workflow: "bugfix" }),
    planTask({ id: "test-1", title: "Написать тесты", workflow: "test-authoring" }),
    planTask({ id: "research-1", title: "Исследовать", workflow: "research" }),
    planTask({ id: "docs-1", title: "Описать", workflow: "docs" }),
  ],
}

export const researchTaskId = "research-task"

export const researchTaskPlan: Plan = {
  tasks: [
    planTask({
      id: researchTaskId,
      title: "Исследовать веб-поверхности",
      paths: ["docs/research"],
      acceptance: [],
      workflow: "research",
    }),
  ],
}

export const researchTaskJob = {
  id: "00000000-0000-4000-8000-000000000040",
  intentId,
  stageId: null,
  runnerId,
  runtime: "dsh",
  status: "succeeded",
  payload: { kind: "research", taskId: researchTaskId },
  result: {
    link: "https://github.com/acme/repo/blob/main/docs/research/2026-12-05-web-surfaces.md",
    diffSummary: {
      files: 1,
      additions: 10,
      deletions: 0,
      entries: [
        {
          path: "docs/research/2026-12-05-web-surfaces.md",
          status: "A",
          additions: 10,
          deletions: 0,
          binary: false,
        },
      ],
    },
  },
  leaseUntil: null,
  attempt: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedAt: "2026-01-01T00:01:00.000Z",
  finishedAt: "2026-01-01T00:02:00.000Z",
}

export const researchTaskEvidence = {
  ...emptyEvidence,
  jobs: [researchTaskJob],
}

export const researchAcceptanceEvidence = {
  ...emptyEvidence,
  acceptance: null,
  research: {
    summary: "Отчёт о веб-поверхностях",
    reportPath: "docs/research/2026-12-05-web-surfaces.md",
    files: ["apps/web/src/pages/IntentOfficePage.tsx"],
    branch: "feat/orchestrator-pipelines",
    commit: "abcdef1234567890",
    prUrl: null,
  },
}


const workProject = (key: string, name: string, id: string) => ({ id, key, name })

const alphaWorkProject = workProject("alpha", "Alpha", projectId)
const apiWorkProject = workProject(
  "api",
  "Api",
  "00000000-0000-4000-8000-000000000041",
)
const betaWorkProject = workProject(
  "beta",
  "Beta",
  "00000000-0000-4000-8000-000000000042",
)
const gammaWorkProject = workProject(
  "gamma",
  "Gamma",
  "00000000-0000-4000-8000-000000000043",
)

const workIntent = (overrides: {
  id: string
  title: string
  status: "building" | "planned" | "accepted" | "awaiting_acceptance"
  project: { id: string; key: string; name: string }
  projects: Array<{ id: string; key: string; name: string }>
  createdAt: string
  acceptedAt?: string | null
  priority?: "low" | "normal" | "high" | "urgent"
}) => ({
  id: overrides.id,
  workspaceId: "00000000-0000-4000-8000-0000000000aa",
  workspaceKey: "platform",
  project: overrides.project,
  projects: overrides.projects,
  title: overrides.title,
  status: overrides.status,
  priority: overrides.priority ?? "normal",
  author: { userId, name: "Ada Lovelace", avatarUrl: null },
  stage:
    overrides.status === "accepted" || overrides.status === "planned"
      ? null
      : { kind: "build" as const, status: "running" as const },
  runner: overrides.status === "building" ? { id: runnerId, name: "build-box" } : null,
  activeSince: overrides.createdAt,
  elapsedMs: 3_600_000,
  findings: { open: 0, blocking: 0 },
  diff: { files: 0, additions: 0, deletions: 0 },
  branch: null,
  commit: null,
  prUrl: null,
  createdAt: overrides.createdAt,
  acceptedAt: overrides.acceptedAt ?? null,
  pausedAt: null,
})

const workIntentAlphaQuestion = workIntent({
  id: "00000000-0000-4000-8000-000000000101",
  title: "Alpha question",
  status: "building",
  project: alphaWorkProject,
  projects: [alphaWorkProject],
  createdAt: "2026-01-01T01:00:00.000Z",
  priority: "high",
})

const workIntentApiQueued = workIntent({
  id: "00000000-0000-4000-8000-000000000102",
  title: "Api queued",
  status: "planned",
  project: apiWorkProject,
  projects: [apiWorkProject],
  createdAt: "2026-01-01T02:00:00.000Z",
})

const workIntentApiAccepted = workIntent({
  id: "00000000-0000-4000-8000-000000000103",
  title: "Api accepted",
  status: "accepted",
  project: apiWorkProject,
  projects: [apiWorkProject],
  createdAt: "2026-01-01T03:00:00.000Z",
  acceptedAt: "2026-01-01T03:30:00.000Z",
})

const workIntentBetaFailed = workIntent({
  id: "00000000-0000-4000-8000-000000000104",
  title: "Beta failed",
  status: "building",
  project: betaWorkProject,
  projects: [betaWorkProject],
  createdAt: "2026-01-01T04:00:00.000Z",
})

const workIntentAcceptance = workIntent({
  id: "00000000-0000-4000-8000-000000000105",
  title: "Alpha and api acceptance",
  status: "awaiting_acceptance",
  project: alphaWorkProject,
  projects: [alphaWorkProject, apiWorkProject],
  createdAt: "2026-01-01T05:00:00.000Z",
})

const workIntentGamma = workIntent({
  id: "00000000-0000-4000-8000-000000000106",
  title: "Gamma work",
  status: "planned",
  project: gammaWorkProject,
  projects: [gammaWorkProject],
  createdAt: "2026-01-01T06:00:00.000Z",
})

export const workView: WorkView = {
  workspace: {
    key: "platform",
    name: "Платформа",
    role: "owner",
    projectCount: 4,
    reservedInteractiveShare: 25,
  },
  projects: [alphaWorkProject, apiWorkProject, betaWorkProject, gammaWorkProject],
  attention: [
    {
      id: "question:00000000-0000-4000-8000-000000000101",
      kind: "question",
      intentId: "00000000-0000-4000-8000-000000000101",
      intentTitle: "Alpha question",
      projectKeys: ["alpha"],
      questionId: "00000000-0000-4000-8000-000000000201",
      questionCount: 2,
      taskId: null,
      runnerId: null,
      createdAt: "2026-01-01T01:30:00.000Z",
      ageMs: 7_200_000,
    },
    {
      id: "acceptance:00000000-0000-4000-8000-000000000105",
      kind: "acceptance",
      intentId: "00000000-0000-4000-8000-000000000105",
      intentTitle: "Alpha and api acceptance",
      projectKeys: ["alpha", "api"],
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId: null,
      createdAt: "2026-01-01T05:10:00.000Z",
      ageMs: 3_600_000,
    },
    {
      id: "gate_failed:00000000-0000-4000-8000-000000000104",
      kind: "gate_failed",
      intentId: "00000000-0000-4000-8000-000000000104",
      intentTitle: "Beta failed",
      projectKeys: ["beta"],
      questionId: null,
      questionCount: 0,
      taskId: "task-1",
      runnerId: null,
      createdAt: "2026-01-01T04:10:00.000Z",
      ageMs: 5_400_000,
    },
    {
      id: "runner_offline:00000000-0000-4000-8000-000000000301",
      kind: "runner_offline",
      intentId: null,
      intentTitle: null,
      projectKeys: ["alpha", "beta"],
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId: "00000000-0000-4000-8000-000000000301",
      createdAt: "2026-01-01T04:20:00.000Z",
      ageMs: 5_280_000,
    },
    {
      id: "missing_runner:gamma",
      kind: "missing_runner",
      intentId: null,
      intentTitle: null,
      projectKeys: ["gamma"],
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId: null,
      createdAt: "2026-01-01T06:10:00.000Z",
      ageMs: 2_400_000,
    },
    {
      id: "missing_runner:api",
      kind: "missing_runner",
      intentId: null,
      intentTitle: null,
      projectKeys: ["api"],
      questionId: null,
      questionCount: 0,
      taskId: null,
      runnerId: null,
      createdAt: "2026-01-01T02:10:00.000Z",
      ageMs: 8_400_000,
    },
  ],
  segments: { all: 6, mine: 3, active: 3, queued: 2, done: 1 },
  intents: {
    items: [
      workIntentGamma,
      workIntentAcceptance,
      workIntentBetaFailed,
      workIntentApiAccepted,
      workIntentApiQueued,
      workIntentAlphaQuestion,
    ],
    nextCursor: null,
  },
  queue: {
    workspaceKey: "platform",
    generatedAt: "2026-01-01T07:00:00.000Z",
    totals: { queued: 2, active: 0, capacity: 2, free: 2, reserved: 1 },
    projects: [
      {
        projectKey: "api",
        projectName: "Api",
        queued: 1,
        active: 0,
        items: [
          {
            jobId: "00000000-0000-4000-8000-000000000402",
            intentId: "00000000-0000-4000-8000-000000000102",
            intentTitle: "Api queued",
            intentPriority: "normal",
            kind: "build",
            lane: "batch",
            position: 1,
            reason: "waiting_slot",
            wait: null,
            queuedAt: "2026-01-01T02:10:00.000Z",
          },
        ],
      },
      {
        projectKey: "gamma",
        projectName: "Gamma",
        queued: 1,
        active: 0,
        items: [
          {
            jobId: "00000000-0000-4000-8000-000000000406",
            intentId: "00000000-0000-4000-8000-000000000106",
            intentTitle: "Gamma work",
            intentPriority: "normal",
            kind: "build",
            lane: "batch",
            position: 1,
            reason: "no_runner",
            wait: null,
            queuedAt: "2026-01-01T06:10:00.000Z",
          },
        ],
      },
    ],
    runners: [
      {
        runnerId: "00000000-0000-4000-8000-000000000301",
        name: "build-box",
        online: true,
        capacity: 2,
        reserved: 1,
        free: 2,
        batchPausedAt: null,
      },
    ],
  },
  health: {
    results: [workIntentApiAccepted],
    checks: { windowMs: 86_400_000, passed: 1, failed: 1 },
    runners: [
      { projectKey: "alpha", online: 1, total: 1 },
      { projectKey: "api", online: 0, total: 0 },
      { projectKey: "beta", online: 1, total: 1 },
      { projectKey: "gamma", online: 0, total: 0 },
    ],
  },
  generatedAt: "2026-01-01T07:00:00.000Z",
}

export const queueView = {
  workspaceKey: "platform",
  generatedAt: isoNow,
  totals: { queued: 1, active: 0, capacity: 2, free: 2, reserved: 0 },
  projects: [
    {
      projectKey: "alpha",
      projectName: "Alpha",
      queued: 1,
      active: 0,
      items: [
        {
          jobId,
          intentId,
          intentTitle: "Хранить интенты",
          intentPriority: "high" as const,
          kind: "build" as const,
          lane: "batch" as const,
          position: 1,
          reason: "waiting_slot" as const,
          wait: null,
          queuedAt: isoNow,
        },
      ],
    },
  ],
  runners: [],
}

export const ciRunnerId = "00000000-0000-4000-8000-000000000301"
export const ciBetaRunnerId = "00000000-0000-4000-8000-000000000302"
export const ciAlphaOnlyRunnerId = "00000000-0000-4000-8000-000000000303"

export const runnerGroupList = {
  groups: [
    {
      id: "group-1",
      position: 0,
      state: "auto" as const,
      reason: null,
      runner: null,
      projects: [
        { id: projectId, key: "alpha", name: "Alpha" },
        { id: "00000000-0000-4000-8000-000000000012", key: "beta", name: "Beta" },
      ],
      eligibleRunnerIds: [ciRunnerId, ciBetaRunnerId],
    },
  ],
}
