import { expect } from "@playwright/test"
import type { Page, Route } from "@playwright/test"

export const userId = "00000000-0000-4000-8000-000000000002"
export const projectId = "00000000-0000-4000-8000-000000000001"
export const intentId = "00000000-0000-4000-8000-000000000003"
export const escalationId = "00000000-0000-4000-8000-000000000004"
export const teammateId = "00000000-0000-4000-8000-000000000028"
export const runnerId = "00000000-0000-4000-8000-000000000021"
export const workspaceId = "00000000-0000-4000-8000-0000000000a1"
export const questionIntentId = "00000000-0000-4000-8000-000000000101"
export const failedIntentId = "00000000-0000-4000-8000-000000000104"
export const acceptanceIntentId = "00000000-0000-4000-8000-000000000105"
export const firstQuestionId = "00000000-0000-4000-8000-000000000201"
export const offlineRunnerId = "00000000-0000-4000-8000-000000000301"

export type Role = "owner" | "editor" | "viewer"

export const user = {
  id: userId,
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
  theme: "dark",
  density: "comfortable",
  timezone: "Europe/Berlin",
  activeProject: "alpha",
}

export const project = {
  id: projectId,
  key: "alpha",
  name: "Alpha",
  description: null,
  repoUrl: "https://github.com/acme/alpha",
  defaultBranch: "main",
  workspaceId,
  workspaceKey: "platform",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
  lastActivityAt: "2026-01-01T00:00:00.000Z",
  health: {
    state: "ready",
    onlineRunners: 1,
    totalRunners: 1,
    activeJobs: 0,
    failedChecks: 0,
  },
}

export const member = (role: Role) => ({
  userId,
  email: user.email,
  name: user.name,
  role,
  createdAt: "2026-01-01T00:00:00.000Z",
})

export const memoryClaim = {
  id: "00000000-0000-4000-8000-0000000000c1",
  projectId,
  intentId: null,
  key: "embedding-cache",
  statement: "The embedding cache returns a hit",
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
}

export const workspaceRef = (role: Role = "owner") => ({
  key: "platform",
  name: "Платформа",
  role,
  projectCount: 1,
})

export const designWorkspaceRef = (role: Role = "editor") => ({
  key: "design",
  name: "Дизайн-система",
  role,
  projectCount: 1,
})

export const workspaceDetail = (role: Role = "owner") => ({
  id: workspaceId,
  key: "platform",
  name: "Платформа",
  reservedInteractiveShare: 50,
  createdAt: "2026-01-01T00:00:00.000Z",
  role,
  counts: { projects: 1, members: 1 },
})

export const invitation = {
  id: "00000000-0000-4000-8000-000000000701",
  email: null,
  role: "viewer",
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  expiresAt: "2026-01-15T00:00:00.000Z",
  acceptedAt: null,
}

export const registrationToken = {
  token: "reg-token-123",
  expiresAt: "2026-01-05T12:15:00.000Z",
}

export const activeNotifications = {
  items: [
    {
      id: `intent:${questionIntentId}`,
      kind: "escalation",
      title: "Какую базу использовать?",
      intentId: questionIntentId,
      questionId: firstQuestionId,
      questionCount: 2,
      taskId: null,
      runnerId: null,
      projectKeys: ["alpha"],
      createdAt: "2026-01-05T09:00:00.000Z",
      ageMs: 7_200_000,
      notificationIds: ["00000000-0000-4000-8000-000000000601"],
    },
  ],
  total: 1,
  generatedAt: "2026-01-05T10:00:00.000Z",
}

export const intent = {
  id: intentId,
  workspaceId,
  workspaceKey: "platform",
  projectId,
  projects: [{ id: projectId, key: "alpha", name: "Alpha" }],
  title: "Хранить интенты",
  statement: "Нужно хранить интенты и их историю.",
  status: "awaiting_acceptance",
  priority: "normal",
  workflowId: "delivery",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  acceptedAt: null,
  pausedAt: null,
}

export const escalation = {
  id: escalationId,
  intentId,
  batchId: escalationId,
  kind: "decision",
  stage: "intake",
  question: "Какую базу использовать?",
  context: "Проект новый, данных нет.",
  options: [
    { id: "postgres", label: "PostgreSQL", meaning: "Реляционная база проекта.", reversible: true },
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

export const journalRows = [
  {
    id: "00000000-0000-4000-8000-000000000601",
    kind: "escalation",
    status: "resolved",
    title: "Вопрос: Какую базу использовать?",
    workspaceId,
    project: { id: projectId, key: "alpha", name: "Alpha" },
    projectKeys: ["alpha"],
    intentId: questionIntentId,
    runnerId: null,
    questionId: firstQuestionId,
    taskId: null,
    createdAt: new Date().toISOString(),
    readAt: new Date().toISOString(),
    resolvedAt: new Date().toISOString(),
  },
  {
    id: "00000000-0000-4000-8000-000000000602",
    kind: "acceptance",
    status: "read",
    title: "Приёмка: хранить интенты",
    workspaceId,
    project: { id: projectId, key: "alpha", name: "Alpha" },
    projectKeys: ["alpha"],
    intentId: acceptanceIntentId,
    runnerId: null,
    questionId: null,
    taskId: null,
    createdAt: new Date().toISOString(),
    readAt: new Date().toISOString(),
    resolvedAt: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000603",
    kind: "gate_failed",
    status: "read",
    title: "Гейт упал: tests",
    workspaceId,
    project: { id: projectId, key: "alpha", name: "Alpha" },
    projectKeys: ["alpha"],
    intentId: failedIntentId,
    runnerId: null,
    questionId: null,
    taskId: "task-1",
    createdAt: new Date().toISOString(),
    readAt: new Date().toISOString(),
    resolvedAt: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000604",
    kind: "runner_offline",
    status: "read",
    title: "Раннер офлайн: build-box",
    workspaceId,
    project: { id: projectId, key: "alpha", name: "Alpha" },
    projectKeys: [],
    intentId: null,
    runnerId: offlineRunnerId,
    questionId: null,
    taskId: null,
    createdAt: new Date().toISOString(),
    readAt: new Date().toISOString(),
    resolvedAt: null,
  },
]

export const unreadQuestionRow = {
  ...journalRows[0],
  id: "00000000-0000-4000-8000-000000000605",
  status: "unread",
  title: "Требуется ответ: Какую базу использовать?",
  readAt: null,
  resolvedAt: null,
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

const stage = {
  id: "00000000-0000-4000-8000-000000000008",
  intentId,
  kind: "build",
  status: "succeeded",
  attempt: 1,
  startedAt: "2026-01-01T00:00:00.000Z",
  finishedAt: "2026-01-01T00:02:00.000Z",
  error: null,
}

export const evidence = (gateStatus: "pass" | "fail") => ({
  decisions: [],
  findings: [],
  verdicts: [],
  stages: [stage],
  jobs: [
    {
      id: "00000000-0000-4000-8000-000000000006",
      intentId,
      stageId: null,
      runnerId,
      runtime: "dsh",
      status: gateStatus === "fail" ? "failed" : "succeeded",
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
            { path: "apps/web/src/App.tsx", status: "M", additions: 12, deletions: 3, binary: false },
          ],
        },
      },
      leaseUntil: null,
      attempt: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      startedAt: "2026-01-01T00:01:00.000Z",
      finishedAt: "2026-01-01T00:02:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000007",
      intentId,
      stageId: null,
      runnerId,
      runtime: "dsh",
      status: "succeeded",
      payload: { kind: "review", taskId: "web-ui" },
      result: null,
      leaseUntil: null,
      attempt: 1,
      createdAt: "2026-01-01T00:02:00.000Z",
      startedAt: "2026-01-01T00:02:00.000Z",
      finishedAt: "2026-01-01T00:03:00.000Z",
    },
  ],
  gates: [
    {
      criterion: "tests",
      status: gateStatus,
      durationMs: 42_000,
      exitCode: gateStatus === "fail" ? 1 : 0,
    },
  ],
  metrics: {
    durationMs: 60_000,
    humanWaitMs: 0,
    attempts: 1,
    inputTokens: 100,
    outputTokens: 200,
    findingsByClass: {},
    gates: {
      pass: gateStatus === "pass" ? 1 : 0,
      fail: gateStatus === "fail" ? 1 : 0,
      skipped: 0,
    },
  },
  acceptance: {
    spec: { id: "00000000-0000-4000-8000-000000000009", version: 1 },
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
        acId: "AC-1",
        testRef: "src/intents.test.ts",
        probe: "pnpm test",
        status: gateStatus === "pass" ? "pass" : "fail",
      },
    ],
    met: gateStatus === "pass" ? 1 : 0,
    total: 1,
    projects: [],
  },
  research: null,
})

export const plan = {
  tasks: [
    {
      id: "web-ui",
      title: "Web UI",
      spec: "Экран рабочего пространства намерения.",
      dependsOn: [],
      paths: ["apps/web/src"],
      acceptance: ["AC-1"],
      reviewLens: "test-reviewer",
      stack: "typescript",
      workflow: "feature-delivery",
    },
  ],
}

const workflowStage = (kind: string, title: string) => ({ id: kind, kind, title })

export const workflowList = {
  items: [
    {
      id: "delivery",
      title: "Delivery",
      scope: "intent",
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
      scope: "intent",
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
      scope: "intent",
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
      scope: "intent",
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
      scope: "intent",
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
      scope: "task",
      stages: [workflowStage("build", "Build")],
    },
    {
      id: "quick-fix",
      title: "Quick fix",
      scope: "task",
      stages: [workflowStage("build", "Build")],
    },
    {
      id: "bugfix",
      title: "Bugfix",
      scope: "task",
      stages: [workflowStage("reproduce", "Reproduce"), workflowStage("build", "Build")],
    },
    {
      id: "test-authoring",
      title: "Test authoring",
      scope: "task",
      stages: [workflowStage("tests", "Tests")],
    },
    {
      id: "research",
      title: "Research",
      scope: "task",
      stages: [workflowStage("research", "Research")],
    },
    {
      id: "docs",
      title: "Docs",
      scope: "task",
      stages: [workflowStage("docs", "Docs")],
    },
  ],
}

export const agent = {
  id: "00000000-0000-4000-8000-000000000030",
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

export const fallbackAgent = {
  ...agent,
  id: "00000000-0000-4000-8000-000000000032",
  slug: "fallback",
  title: "Fallback",
  role: "Generalist",
  runs: 0,
  builtin: true,
  fallback: true,
}

export const agentSkill = {
  id: "00000000-0000-4000-8000-000000000031",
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

const activeRunnerJob = {
  id: "00000000-0000-4000-8000-000000000006",
  intentId,
  intentTitle: intent.title,
  stage: "build",
  status: "running",
  startedAt: "2026-01-01T00:00:00.000Z",
}

export const runner = {
  id: runnerId,
  name: "macbook-antona",
  ownerUserId: userId,
  os: "linux",
  arch: "x64",
  version: "0.1.0",
  capabilities: ["build", "test"],
  adapters: [{ id: "cli", label: "CLI (codex)" }],
  maxConcurrentJobs: 4,
  cpuCores: 8,
  cpuLoadPercent: 42,
  memoryUsedBytes: 8589934592,
  memoryTotalBytes: 17179869184,
  ownerName: user.name,
  status: "online",
  lastSeenAt: "2026-01-01T00:00:00.000Z",
  revokedAt: null,
  pinnedVersion: null,
  autoUpdate: true,
  latestVersion: "0.1.0",
  updateAvailable: false,
  lastUpdate: null,
  batchPausedAt: null,
  projectKeys: ["alpha"],
  staleProjectKeys: [],
}

export const revokedRunner = {
  ...runner,
  id: "00000000-0000-4000-8000-000000000022",
  name: "old-box",
  status: "revoked",
  revokedAt: "2026-01-01T00:00:00.000Z",
}

export const surfaceQueue = {
  workspaceKey: "platform",
  generatedAt: "2026-01-05T10:00:00.000Z",
  totals: { queued: 1, active: 1, capacity: 2, free: 1, reserved: 1 },
  projects: [
    {
      projectKey: "web",
      projectName: "Web",
      queued: 1,
      active: 0,
      items: [
        {
          jobId: "00000000-0000-4000-8000-000000000801",
          intentId: questionIntentId,
          intentTitle: "Ответить на вопрос",
          intentPriority: "normal",
          kind: "build",
          lane: "batch",
          position: 1,
          reason: "no_runner",
          wait: null,
          queuedAt: "2026-01-05T09:30:00.000Z",
        },
      ],
    },
    {
      projectKey: "alpha",
      projectName: "Alpha",
      queued: 1,
      active: 1,
      items: [
        {
          jobId: "00000000-0000-4000-8000-000000000802",
          intentId,
          intentTitle: intent.title,
          intentPriority: "normal",
          kind: "build",
          lane: "batch",
          position: 2,
          reason: "waiting_slot",
          wait: { minMs: 480_000, maxMs: 720_000 },
          queuedAt: "2026-01-05T09:40:00.000Z",
        },
      ],
    },
  ],
  runners: [
    {
      runnerId,
      name: runner.name,
      online: true,
      capacity: 2,
      reserved: 1,
      free: 1,
      batchPausedAt: null,
    },
  ],
}

export const emptyQueue = {
  workspaceKey: "platform",
  generatedAt: "2026-01-01T00:00:00.000Z",
  totals: { queued: 0, active: 0, capacity: 2, free: 2, reserved: 0 },
  projects: [],
  runners: [],
}

const intentSummary = (status: string) => ({
  id: intentId,
  workspaceId,
  workspaceKey: "platform",
  project: { id: projectId, key: "alpha", name: "Alpha" },
  projects: [{ id: projectId, key: "alpha", name: "Alpha" }],
  title: intent.title,
  status,
  priority: "normal",
  author: { userId, name: user.name, avatarUrl: null },
  stage: { kind: "build", status: status === "building" ? "running" : "succeeded" },
  runner: { id: runnerId, name: runner.name },
  activeSince: "2026-01-01T00:00:00.000Z",
  elapsedMs: 120_000,
  findings: { open: 0, blocking: 0 },
  diff: { files: 1, additions: 12, deletions: 3 },
  branch: "intentra/web-ui",
  commit: "abcdef1234567890",
  prUrl: null,
  createdAt: intent.createdAt,
  acceptedAt: null,
  pausedAt: null,
})

const acceptedResults = [
  { id: "00000000-0000-4000-8000-000000000111", title: "Результат A", acceptedAt: "2026-01-04T10:00:00.000Z" },
  { id: "00000000-0000-4000-8000-000000000112", title: "Результат B", acceptedAt: "2026-01-03T10:00:00.000Z" },
  { id: "00000000-0000-4000-8000-000000000113", title: "Результат C", acceptedAt: "2026-01-02T10:00:00.000Z" },
].map((entry) => ({
  ...intentSummary("accepted"),
  id: entry.id,
  title: entry.title,
  stage: null,
  acceptedAt: entry.acceptedAt,
}))

const workAttention = [
  {
    id: `question:${questionIntentId}`,
    kind: "question",
    intentId: questionIntentId,
    intentTitle: "Ответить на вопрос",
    projectKeys: ["alpha"],
    questionId: firstQuestionId,
    questionCount: 2,
    taskId: null,
    runnerId: null,
    createdAt: "2026-01-05T09:00:00.000Z",
    ageMs: 7_200_000,
  },
  {
    id: `acceptance:${acceptanceIntentId}`,
    kind: "acceptance",
    intentId: acceptanceIntentId,
    intentTitle: "Принять UI",
    projectKeys: ["alpha"],
    questionId: null,
    questionCount: 0,
    taskId: null,
    runnerId: null,
    createdAt: "2026-01-05T08:00:00.000Z",
    ageMs: 10_800_000,
  },
  {
    id: `gate_failed:${failedIntentId}`,
    kind: "gate_failed",
    intentId: failedIntentId,
    intentTitle: "Починить проверку",
    projectKeys: ["alpha"],
    questionId: null,
    questionCount: 0,
    taskId: "task-1",
    runnerId: null,
    createdAt: "2026-01-05T07:00:00.000Z",
    ageMs: 14_400_000,
  },
  {
    id: `runner_offline:${offlineRunnerId}`,
    kind: "runner_offline",
    intentId: null,
    intentTitle: null,
    projectKeys: ["alpha"],
    questionId: null,
    questionCount: 0,
    taskId: null,
    runnerId: offlineRunnerId,
    createdAt: "2026-01-05T06:00:00.000Z",
    ageMs: 18_000_000,
  },
]

export const emptyWorkView = () => ({
  workspace: {
    key: "platform",
    name: "Платформа",
    role: "owner",
    projectCount: 1,
    reservedInteractiveShare: 50,
  },
  projects: [{ id: projectId, key: "alpha", name: "Alpha" }],
  attention: [],
  segments: { all: 0, mine: 0, active: 0, queued: 0, done: 0 },
  intents: { items: [], nextCursor: null },
  queue: {
    workspaceKey: "platform",
    generatedAt: "2026-01-05T10:00:00.000Z",
    totals: { queued: 0, active: 0, capacity: 0, free: 0, reserved: 0 },
    projects: [],
    runners: [],
  },
  health: {
    results: [],
    checks: { windowMs: 86_400_000, passed: 0, failed: 0 },
    runners: [{ projectKey: "alpha", online: 0, total: 0 }],
  },
  generatedAt: "2026-01-05T10:00:00.000Z",
})

export type WorkFilter = { project?: string | null; segment?: string | null }

const segmentOfStatus = (status: string): "active" | "queued" | "done" => {
  if (["building", "verifying", "awaiting_acceptance"].includes(status)) return "active"
  if (["accepted", "rejected", "cancelled", "dropped"].includes(status)) return "done"
  return "queued"
}

export const platformWorkView = (role: Role = "owner", filter: WorkFilter = {}) => {
  const project = filter.project ?? null
  const segment = filter.segment ?? "all"
  const inProject = (projectKeys: string[]): boolean =>
    project === null || projectKeys.includes(project)
  const items = [
    { ...intentSummary("building"), id: questionIntentId, title: "Ответить на вопрос" },
    { ...intentSummary("awaiting_acceptance"), id: acceptanceIntentId, title: "Принять UI" },
    { ...intentSummary("building"), id: failedIntentId, title: "Починить проверку" },
  ].filter(
    (item) =>
      inProject(item.projects.map((entry) => entry.key)) &&
      (segment === "all" || segmentOfStatus(item.status) === segment),
  )
  const narrowsQueue = project !== null && project !== "alpha"
  return {
    workspace: {
      key: "platform",
      name: "Платформа",
      role,
      projectCount: 1,
      reservedInteractiveShare: 50,
    },
    projects: [{ id: projectId, key: "alpha", name: "Alpha" }],
    attention: workAttention.filter((card) => inProject(card.projectKeys)),
    segments: { all: 3, mine: 2, active: 2, queued: 1, done: 0 },
    intents: { items, nextCursor: null },
    queue: {
      workspaceKey: "platform",
      generatedAt: "2026-01-05T10:00:00.000Z",
      totals: narrowsQueue
        ? { queued: 0, active: 0, capacity: 0, free: 0, reserved: 0 }
        : { queued: 1, active: 1, capacity: 2, free: 1, reserved: 1 },
      projects: narrowsQueue
        ? []
        : [{ projectKey: "alpha", projectName: "Alpha", queued: 1, active: 1, items: [] }],
      runners: narrowsQueue
        ? []
        : [
            {
              runnerId,
              name: runner.name,
              online: true,
              capacity: 2,
              reserved: 1,
              free: 1,
              batchPausedAt: null,
            },
          ],
    },
    health: {
      results: acceptedResults,
      checks: { windowMs: 86_400_000, passed: 1, failed: 0 },
      runners: [{ projectKey: "alpha", online: 1, total: 1 }],
    },
    generatedAt: "2026-01-05T10:00:00.000Z",
  }
}

export type ChannelPatch = {
  preferences?: { kind: string; channel: string; enabled: boolean }[]
  quietHours?: { enabled?: boolean; start?: string; end?: string }
}

export type PulseState = {
  signedIn: boolean
  intentStatus: string
  gateStatus: "pass" | "fail"
  answerBody: unknown
  reworkBody: unknown
  acceptCalls: number
  startCalls: number
  dropBody: unknown
  started: boolean
  todayMode: "data" | "empty" | "error"
  todayDelayMs: number
  todayFailsAfterFirst: boolean
  todayCalls: number
  workMode: "data" | "empty" | "error" | "long"
  workDelayMs: number
  workCalls: number
  createBody: unknown
  channelPatches: ChannelPatch[]
  invitationToken: string | null
  contextPatches: { workspaceKey?: string }[]
  batchPauses: boolean[]
  inviteOutcome: "ok" | "not-found"
}

const channelKinds = ["escalation", "acceptance", "gate_failed", "runner_offline"] as const

const initialChannelSettings = () => ({
  channels: {
    push: { available: true, reason: null },
    telegram: { available: true, reason: null },
    email: { available: true, reason: null },
  },
  preferences: channelKinds.map((kind) => ({
    kind,
    inApp: true,
    push: false,
    telegram: false,
    email: false,
  })),
  quietHours: { enabled: true, start: "22:00", end: "08:00", timezone: "Europe/Berlin" },
  push: { publicKey: null, subscriptions: [] },
  telegram: { linked: false, username: null },
  digestHour: "08:00",
})

type ChannelSettingsFixture = ReturnType<typeof initialChannelSettings>

const applyChannelPatch = (
  current: ChannelSettingsFixture,
  patch: ChannelPatch,
): ChannelSettingsFixture => ({
  ...current,
  preferences: current.preferences.map((preference) => {
    const changes = (patch.preferences ?? []).filter((change) => change.kind === preference.kind)
    if (changes.length === 0) return preference
    const next: Record<string, unknown> = { ...preference }
    for (const change of changes) next[change.channel] = change.enabled
    return next as (typeof current.preferences)[number]
  }),
  quietHours:
    patch.quietHours === undefined
      ? current.quietHours
      : { ...current.quietHours, ...patch.quietHours },
})

export type PulseOptions = {
  role?: Role
  signedIn?: boolean
  intentStatus?: string
  gateStatus?: "pass" | "fail"
  todayMode?: "data" | "empty" | "error"
  todayDelayMs?: number
  todayFailsAfterFirst?: boolean
  workMode?: "data" | "empty" | "error" | "long"
  workDelayMs?: number
  isAdmin?: boolean
  noProjects?: boolean
  officeFlow?: boolean
  queueMode?: "empty" | "surface"
  inviteOutcome?: "ok" | "not-found"
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: { "cache-control": "no-store" },
    body: JSON.stringify(body),
  })

const installedPages = new WeakSet<Page>()

export const installPulseApi = async (
  page: Page,
  options: PulseOptions = {},
): Promise<PulseState> => {
  if (installedPages.has(page)) {
    await page.unrouteAll({ behavior: "ignoreErrors" })
    await page.addInitScript(() => {
      try {
        indexedDB.deleteDatabase("intentra.read-cache")
      } catch {
        return
      }
    })
  }
  installedPages.add(page)
  const role = options.role ?? "owner"
  const isAdmin = options.isAdmin ?? false
  const noProjects = options.noProjects ?? false
  const queueMode = options.queueMode ?? "empty"
  const state: PulseState = {
    signedIn: options.signedIn ?? true,
    intentStatus: options.intentStatus ?? intent.status,
    gateStatus: options.gateStatus ?? "pass",
    answerBody: null,
    reworkBody: null,
    acceptCalls: 0,
    startCalls: 0,
    dropBody: null,
    started: false,
    todayMode: options.todayMode ?? "data",
    todayDelayMs: options.todayDelayMs ?? 0,
    todayFailsAfterFirst: options.todayFailsAfterFirst ?? false,
    todayCalls: 0,
    workMode: options.workMode ?? "data",
    workDelayMs: options.workDelayMs ?? 0,
    workCalls: 0,
    createBody: null,
    channelPatches: [],
    invitationToken: null,
    contextPatches: [],
    batchPauses: [],
    inviteOutcome: options.inviteOutcome ?? "ok",
  }

  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }))
  await page.route(/\/api\/events(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      body: ": ok\n\n",
    }),
  )
  await page.route("**/api/workflows", (route) => json(route, workflowList))
  await page.route("**/api/auth/me", (route) =>
    state.signedIn
      ? json(route, {
          ...user,
          isAdmin,
          activeProject: noProjects ? null : user.activeProject,
          theme: user.theme,
          timezone: user.timezone,
        })
      : json(route, { code: "AUTH_REQUIRED", message: "Authentication required" }, 401),
  )
  await page.route(/\/api\/auth\/login(\?.*)?$/, (route) => {
    state.signedIn = true
    return route.fulfill({ status: 302, headers: { location: "/work" } })
  })
  const platformWorkspace: { key: string; name: string; role: Role; projectCount: number } = {
    key: "platform",
    name: "Платформа",
    role,
    projectCount: 1,
  }
  const designWorkspace: { key: string; name: string; role: Role; projectCount: number } = {
    key: "design",
    name: "Дизайн-система",
    role: "editor",
    projectCount: 1,
  }
  const contextWorkspaces = [platformWorkspace, designWorkspace]
  const contextWith = (activeWorkspace: { key: string; name: string; role: Role }) => ({
    user: { ...user, isAdmin },
    workspaces: contextWorkspaces,
    activeWorkspace,
    activeProject: { key: "alpha", name: "Alpha", role },
    projects: [
      {
        ...project,
        role,
        counts: { intents: 1, openIntents: 1, members: 1, runners: 1, openEscalations: 1 },
      },
    ],
  })
  await page.route("**/api/me/context*", (route) => {
    if (noProjects) {
      return json(route, {
        user: { ...user, isAdmin, activeProject: null },
        workspaces: [],
        activeWorkspace: null,
        activeProject: null,
        projects: [],
      })
    }
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { workspaceKey?: string }
      state.contextPatches.push(body)
      const selected = contextWorkspaces.find(
        (workspace) => workspace.key === body.workspaceKey,
      )
      return json(route, contextWith(selected ?? platformWorkspace))
    }
    return json(route, contextWith(platformWorkspace))
  })
  await page.route("**/api/workspaces/platform/work*", async (route) => {
    state.workCalls += 1
    if (state.workDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, state.workDelayMs))
    }
    if (state.workMode === "error") {
      return json(route, { code: "INTERNAL", message: "boom" }, 500)
    }
    if (state.workMode === "empty") {
      return json(route, emptyWorkView())
    }
    const url = new URL(route.request().url())
    const view = platformWorkView(role, {
      project: url.searchParams.get("project"),
      segment: url.searchParams.get("segment"),
    })
    if (state.workMode === "long") {
      view.intents.items = Array.from({ length: 12 }, (_, index) => ({
        ...intentSummary("queued"),
        id: `00000000-0000-4000-8000-0000000009${String(index).padStart(2, "0")}`,
        title: `Длинный список ${String(index + 1)}`,
      }))
      view.segments.all = 12
      return json(route, view)
    }
    if (state.answerBody !== null) {
      view.attention = view.attention.filter((card) => card.kind !== "question")
    }
    return json(route, view)
  })
  await page.route("**/api/workspaces/platform/intents", (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const body = route.request().postDataJSON() as {
      title?: string
      statement?: string
      priority?: string
      projectKeys?: string[]
    }
    state.createBody = body
    return json(
      route,
      {
        ...intent,
        title: body.title ?? intent.title,
        statement: body.statement ?? intent.statement,
        priority: body.priority ?? intent.priority,
        status: "draft",
      },
      201,
    )
  })
  await page.route("**/api/memory/health", (route) =>
    json(route, {
      degraded: false,
      services: [
        { service: "falkordb", ok: true, since: "2026-01-01T00:00:00.000Z", error: null },
        { service: "qdrant", ok: true, since: "2026-01-01T00:00:00.000Z", error: null },
        { service: "ollama", ok: true, since: "2026-01-01T00:00:00.000Z", error: null },
      ],
    }),
  )
  await page.route("**/api/projects/alpha/memory/bundle*", (route) =>
    json(route, { claims: [], decisions: [] }),
  )
  await page.route("**/api/projects/alpha/sources", (route) =>
    json(route, { mode: "empty", paths: [] }),
  )
  await page.route("**/api/projects/alpha/study", (route) =>
    json(route, {
      run: {
        intentId: null,
        intentStatus: null,
        state: "none",
        stage: null,
        reason: null,
        updatedAt: null,
      },
      sources: { mode: "empty", paths: [] },
      runnerOnline: false,
      canRefresh: false,
      refreshBlockedBy: ["no_runner", "no_source"],
    }),
  )
  await page.route("**/api/projects/alpha/memory/graph*", (route) =>
    json(route, {
      nodes: [],
      edges: [],
      updatedAt: "2026-01-01T00:00:00.000Z",
      degraded: false,
    }),
  )
  await page.route("**/api/projects/alpha/memory/search*", (route) => json(route, { items: [] }))
  await page.route("**/api/workspaces/platform/memory", (route) =>
    json(route, { claims: [memoryClaim], decisions: [] }),
  )
  await page.route("**/api/workspaces/platform/memory/search*", (route) =>
    json(route, {
      items: [
        {
          id: memoryClaim.id,
          kind: "fact",
          projectId,
          text: memoryClaim.statement,
          score: 0.9,
          meta: { status: "fresh", createdAt: memoryClaim.createdAt },
        },
      ],
      degraded: false,
    }),
  )
  if (isAdmin) {
    await page.route("**/api/admin/agents*", (route) =>
      json(route, { items: [agent, fallbackAgent], nextCursor: null }),
    )
    await page.route("**/api/admin/skills*", (route) =>
      json(route, { items: [agentSkill], nextCursor: null }),
    )
  }
  await page.route("**/api/notifications/unread-count*", (route) =>
    json(route, { count: state.answerBody === null ? 1 : 0 }),
  )
  await page.route("**/api/notifications/*/read", (route) =>
    json(route, {
      id: unreadQuestionRow.id,
      status: "read",
      readAt: new Date().toISOString(),
      unreadCount: 0,
    }),
  )
  await page.route("**/api/notifications*", (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get("unread") === "true") {
      const answered = state.answerBody !== null
      return json(route, {
        items: answered ? [] : [unreadQuestionRow],
        nextCursor: null,
        unreadCount: answered ? 0 : 1,
      })
    }
    const status = url.searchParams.get("status")
    const items =
      status === "resolved"
        ? journalRows.filter((row) => row.status === "resolved")
        : status === "read"
          ? journalRows.filter((row) => row.status === "read")
          : journalRows
    return json(route, { items, nextCursor: null, unreadCount: 1 })
  })
  await page.route("**/api/workspaces/*/queue", (route) =>
    json(
      route,
      queueMode === "surface" ? surfaceQueue : emptyQueue,
    ),
  )
  await page.route("**/api/intents/*/runner-groups", (route) =>
    json(route, { groups: [] }),
  )
  await page.route("**/api/search*", (route) => {
    const url = new URL(route.request().url())
    return json(route, {
      query: url.searchParams.get("q") ?? "",
      projects: [],
      intents: [],
      runners: [],
      memory: [],
      total: 0,
    })
  })
  let pausedAt: string | null = null
  let priority = intent.priority
  let channelSettings = initialChannelSettings()
  await page.route("**/api/channels", (route) => {
    if (route.request().method() !== "PATCH") return json(route, channelSettings)
    const patch = route.request().postDataJSON() as ChannelPatch
    state.channelPatches.push(patch)
    channelSettings = applyChannelPatch(channelSettings, patch)
    return json(route, channelSettings)
  })
  await page.route("**/api/today*", async (route) => {
    state.todayCalls += 1
    if (state.todayDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, state.todayDelayMs))
    }
    if (state.todayFailsAfterFirst && state.todayCalls === 1) {
      return json(route, {
        project: { key: "alpha", name: "Alpha", role },
        requiresYou: { escalations: [], awaitingAcceptance: [] },
        inMotion: [],
        runners: [],
        week: { days: [], total: 0 },
      })
    }
    if (state.todayMode === "error" || (state.todayFailsAfterFirst && state.todayCalls > 1)) {
      return json(route, { code: "INTERNAL", message: "boom" }, 500)
    }
    if (state.todayMode === "empty") {
      return json(route, {
        project: null,
        requiresYou: { escalations: [], awaitingAcceptance: [] },
        inMotion: [],
        runners: [],
        week: { days: [], total: 0 },
      })
    }
    return json(route, {
      project: { key: "alpha", name: "Alpha", role },
      requiresYou: {
        escalations: [],
        awaitingAcceptance: [{ id: intentId, title: intent.title, project: "alpha" }],
      },
      inMotion: [intentSummary(state.intentStatus)],
      runners: [runner],
      week: { days: [], total: 0 },
    })
  })
  await page.route("**/api/projects/alpha/members", (route) =>
    json(route, { items: [member(role)], nextCursor: null }),
  )
  await page.route("**/api/projects/alpha/runners", (route) =>
    json(route, { items: [runner, revokedRunner], nextCursor: null }),
  )
  await page.route("**/api/projects/*/runners/registration-token", (route) =>
    json(route, registrationToken),
  )
  await page.route("**/api/projects/alpha", (route) => json(route, project))
  await page.route("**/api/projects", (route) =>
    json(route, { items: noProjects ? [] : [project], nextCursor: null }),
  )
  await page.route("**/api/runners", (route) =>
    json(route, { items: [runner, revokedRunner], nextCursor: null }),
  )
  await page.route(/\/api\/runners\/[0-9a-f-]+$/, (route) =>
    json(route, {
      runner,
      ownerName: runner.ownerName,
      projectKeys: ["alpha"],
      staleProjectKeys: [],
      activeJobs: [activeRunnerJob],
      lastJob: null,
      heartbeat: { lastSeenAt: runner.lastSeenAt, ageMs: 120_000 },
      branch: "intentra/web-ui",
      commit: "abcdef1234567890",
      prUrl: null,
      diff: { files: 1, additions: 12, deletions: 3, entries: [] },
    }),
  )
  await page.route("**/api/intents*", (route) => {
    const url = new URL(route.request().url())
    return json(route, {
      items:
        url.searchParams.get("status") === "accepted"
          ? acceptedResults
          : [intentSummary(state.intentStatus)],
      nextCursor: null,
    })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/answers$/, (route) => {
    const body = route.request().postDataJSON() as {
      batchId?: string
      answers?: { escalationId?: string; optionId?: string; customAnswer?: string }[]
    }
    state.answerBody = body
    state.intentStatus = "awaiting_acceptance"
    const answer = body.answers?.[0]
    const custom = answer?.customAnswer ?? null
    const option = escalation.options.find((entry) => entry.id === answer?.optionId)
    return json(route, {
      batchId: body.batchId,
      answers: [
        {
          escalation: {
            ...escalation,
            status: "answered",
            answerOption: custom === null ? (answer?.optionId ?? null) : "custom",
          },
          decision: {
            id: "00000000-0000-4000-8000-000000000005",
            projectId,
            intentId,
            question: escalation.question,
            answer: custom ?? option?.label ?? "",
            rationale: null,
            alternatives: ["PostgreSQL"],
            status: "accepted",
            supersedesId: null,
            authorKind: "user",
            authorId: userId,
            evidence: null,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        },
      ],
    })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/start$/, (route) => {
    state.startCalls += 1
    state.started = true
    return json(route, { ...intent, status: "clarifying" })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/drop$/, (route) => {
    state.dropBody = route.request().postDataJSON()
    state.intentStatus = "dropped"
    return json(route, { ...intent, status: "dropped" })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/pause$/, (route) => {
    pausedAt = "2026-01-01T03:00:00.000Z"
    return json(route, { ...intent, status: state.intentStatus, pausedAt })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/resume$/, (route) => {
    pausedAt = null
    return json(route, { ...intent, status: state.intentStatus, pausedAt })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/accept$/, (route) => {
    state.acceptCalls += 1
    state.intentStatus = "accepted"
    return json(route, {
      ...intent,
      status: "accepted",
      acceptedAt: "2026-01-01T01:00:00.000Z",
    })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/rework$/, (route) => {
    state.reworkBody = route.request().postDataJSON()
    state.intentStatus = "building"
    return json(route, {
      intent: { ...intent, status: "building" },
      job: null,
    })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/evidence$/, (route) =>
    json(
      route,
      options.officeFlow === true && !state.started
        ? { ...evidence(state.gateStatus), stages: [] }
        : evidence(state.gateStatus),
    ),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/findings$/, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/spec$/, (route) => json(route, specBundle))
  await page.route(/\/api\/intents\/[0-9a-f-]+\/spec\/versions$/, (route) =>
    json(route, {
      items: [
        {
          id: "00000000-0000-4000-8000-000000000009",
          intentId,
          version: 1,
          status: "approved",
          sha256: "a".repeat(64),
          createdAt: stage.startedAt,
        },
      ],
    }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/jobs$/, (route) =>
    json(route, {
      items: [
        {
          id: "00000000-0000-4000-8000-000000000006",
          intentId,
          stageId: null,
          runnerId,
          runtime: "dsh",
          status: state.gateStatus === "fail" ? "failed" : "succeeded",
          payload: { kind: "build", taskId: "web-ui" },
          result: null,
          leaseUntil: null,
          attempt: 1,
          createdAt: stage.startedAt,
          startedAt: stage.startedAt,
          finishedAt: stage.finishedAt,
        },
        {
          id: "00000000-0000-4000-8000-000000000007",
          intentId,
          stageId: null,
          runnerId,
          runtime: "dsh",
          status: "succeeded",
          payload: { kind: "review", taskId: "web-ui" },
          result: null,
          leaseUntil: null,
          attempt: 1,
          createdAt: stage.finishedAt,
          startedAt: stage.finishedAt,
          finishedAt: stage.finishedAt,
        },
      ],
      nextCursor: null,
    }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/messages(\?.*)?$/, (route) =>
    json(route, {
      items: [
        {
          id: "00000000-0000-4000-8000-000000000301",
          intentId,
          role: "user",
          body: "Какая база нужна?",
          author: { userId: teammateId, name: "Grace Hopper", avatarUrl: null },
          createdAt: "2026-01-01T00:02:00.000Z",
        },
        {
          id: "00000000-0000-4000-8000-000000000302",
          intentId,
          role: "assistant",
          body: "Контекст намерения собран.",
          author: null,
          createdAt: "2026-01-01T00:01:00.000Z",
        },
      ],
      nextCursor: null,
    }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/memory$/, (route) =>
    json(route, { claims: [], decisions: [] }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/plan$/, (route) => json(route, plan))
  await page.route(/\/api\/intents\/[0-9a-f-]+\/overview$/, (route) =>
    json(route, {
      intent: { ...intent, status: state.intentStatus, pausedAt },
      project: { key: "alpha", name: "Alpha" },
      stages:
        options.officeFlow === true && !state.started
          ? []
          : [
              state.started
                ? { ...stage, kind: "intake", status: "running", finishedAt: null }
                : stage,
            ],
      activeJob: null,
      lastEvent: null,
      next: { kind: "verify", status: "pending" },
    }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/?$/, (route) => {
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { priority?: string }
      if (body.priority !== undefined) priority = body.priority
      return json(route, { ...intent, status: state.intentStatus, pausedAt, priority })
    }
    return json(route, {
      intent: { ...intent, status: state.intentStatus, pausedAt, priority },
      card: null,
      participants: [
        { userId, name: user.name, avatarUrl: user.avatarUrl, role: "owner" },
        { userId: teammateId, name: "Grace Hopper", avatarUrl: null, role: "participant" },
      ],
      openEscalations:
        state.answerBody === null && state.intentStatus === "awaiting_acceptance"
          ? [escalation]
          : [],
    })
  })
  await page.route("**/api/workspaces", (route) =>
    json(route, {
      items: contextWorkspaces.map(({ key, name, role: itemRole, projectCount }) => ({
        key,
        name,
        role: itemRole,
        projectCount,
      })),
    }),
  )
  await page.route("**/api/workspaces/*", (route) => {
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as {
        name?: string
        key?: string
        reservedInteractiveShare?: number
      }
      return json(route, { ...workspaceDetail(role), ...body })
    }
    return json(route, workspaceDetail(role))
  })
  await page.route("**/api/workspaces/*/members", (route) => {
    if (route.request().method() === "DELETE") return route.fulfill({ status: 204, body: "" })
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { role?: Role }
      return json(route, { ...member(role), role: body.role ?? role })
    }
    return json(route, { items: [member(role)], nextCursor: null })
  })
  await page.route("**/api/workspaces/*/invitations", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { email?: string | null; role?: Role }
      return json(
        route,
        {
          invitation: {
            ...invitation,
            email: body.email ?? null,
            role: body.role ?? invitation.role,
          },
          token: "invite-token-2f4c",
          link: "https://intentra.example/invite#invite-token-2f4c",
          emailSent: false,
        },
        201,
      )
    }
    return json(route, { items: [invitation] })
  })
  await page.route("**/api/workspaces/*/notifications/active", (route) =>
    json(route, activeNotifications),
  )
  await page.route("**/api/invitations/accept", (route) => {
    const body = route.request().postDataJSON() as { token?: string }
    state.invitationToken = body.token ?? null
    if (state.inviteOutcome === "not-found") {
      return json(route, { code: "NOT_FOUND", message: "Invitation not found" }, 404)
    }
    return json(route, { key: "platform", name: "Платформа", role: "editor", projectCount: 1 })
  })
  await page.route("**/api/runners/*/batch-pause", (route) => {
    const body = route.request().postDataJSON() as { paused?: boolean }
    const paused = body.paused === true
    state.batchPauses.push(paused)
    return json(route, { ...runner, batchPausedAt: paused ? new Date().toISOString() : null })
  })
  return state
}

export const collectConsoleErrors = (page: Page): string[] => {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

const UNAUTHENTICATED_BOOT = /^Failed to load resource: the server responded with a status of 401/

export const expectNoConsoleErrors = (errors: string[]): void => {
  expect(errors.filter((error) => !UNAUTHENTICATED_BOOT.test(error))).toEqual([])
}
