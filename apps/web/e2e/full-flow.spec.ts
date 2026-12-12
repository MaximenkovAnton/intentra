import { expect, test } from "@playwright/test"
import type { Page, Route } from "@playwright/test"
import { workflowList } from "./support/pulse"

const userId = "00000000-0000-4000-8000-000000000002"
const projectId = "00000000-0000-4000-8000-000000000001"
const intentId = "00000000-0000-4000-8000-000000000003"
const escalationId = "00000000-0000-4000-8000-000000000004"

const user = {
  id: userId,
  email: "ada@example.com",
  name: "Ada Lovelace",
  avatarUrl: null,
  locale: "ru",
  isAdmin: false,
}

const project = {
  id: projectId,
  key: "alpha",
  name: "Alpha",
  description: null,
  repoUrl: null,
  defaultBranch: "main",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
}

const member = (role: "owner" | "editor" | "viewer") => ({
  userId,
  email: "ada@example.com",
  name: "Ada Lovelace",
  role,
  createdAt: "2026-01-01T00:00:00.000Z",
})

const intent = {
  id: intentId,
  projectId,
  title: "Хранить интенты",
  statement: "Нужно хранить интенты и их историю.",
  status: "clarifying",
  priority: "normal",
  createdBy: userId,
  createdAt: "2026-01-01T00:00:00.000Z",
  acceptedAt: null,
  pausedAt: null,
}

const escalation = {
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

const emptyEvidence = {
  decisions: [],
  findings: [],
  verdicts: [],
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
  jobs: [
    {
      id: "00000000-0000-4000-8000-000000000006",
      intentId,
      stageId: null,
      runnerId: null,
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
  ],
  gates: [{ criterion: "tests", status: "pass", durationMs: 42_000, exitCode: 0 }],
  metrics: {
    durationMs: 60_000,
    humanWaitMs: 0,
    attempts: 1,
    inputTokens: 100,
    outputTokens: 200,
    findingsByClass: {},
    gates: { pass: 1, fail: 0, skipped: 0 },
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
        status: "pass",
      },
    ],
    met: 1,
    total: 1,
  },
}

const plan = {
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
      workflow: "frontend",
    },
  ],
}

const specBundle = {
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

type ApiState = {
  answerBody: unknown
  intentStatus: string
  created: boolean
  signedIn: boolean
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const installApi = async (
  page: Page,
  role: "owner" | "editor" | "viewer",
  signedIn = false,
): Promise<ApiState> => {
  const state: ApiState = {
    answerBody: null,
    intentStatus: "clarifying",
    created: false,
    signedIn,
  }

  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }))
  await page.route("**/api/workflows", (route) => json(route, workflowList))
  await page.route(/\/api\/events(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      body: ": ok\n\n",
    }),
  )
  await page.route("**/api/auth/me", (route) =>
    state.signedIn
      ? json(route, user)
      : json(route, { code: "AUTH_REQUIRED", message: "Authentication required" }, 401),
  )
  await page.route(/\/api\/auth\/login(\?.*)?$/, (route) => {
    state.signedIn = true
    return route.fulfill({ status: 302, headers: { location: "/overview" } })
  })
  await page.route("**/api/projects/alpha/members", (route) =>
    json(route, { items: [member(role)], nextCursor: null }),
  )
  await page.route("**/api/projects/alpha/intents", (route) => {
    if (route.request().method() === "POST") {
      state.created = true
      return json(route, intent, 201)
    }
    return json(route, {
      items: state.created
        ? [
            {
              ...intent,
              status: state.intentStatus,
              author: { userId, name: "Ada Lovelace", avatarUrl: null },
            },
          ]
        : [],
      nextCursor: null,
    })
  })
  await page.route("**/api/projects/alpha", (route) => json(route, project))
  await page.route("**/api/projects", (route) =>
    route.request().method() === "GET" ? json(route, { items: [project], nextCursor: null }) : json(route, project, 201),
  )
  await page.route("**/api/runners", (route) => json(route, { items: [], nextCursor: null }))
  await page.route("**/api/notifications/unread-count", (route) => json(route, { count: 0 }))
  await page.route("**/api/notifications*", (route) =>
    json(route, { items: [], nextCursor: null, unreadCount: 0 }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/answers$/, (route) => {
    state.answerBody = route.request().postDataJSON()
    state.intentStatus = "awaiting_acceptance"
    return json(route, {
      batchId: escalationId,
      answers: [
        {
          escalation: { ...escalation, status: "answered", answerOption: "sqlite" },
          decision: {
            id: "00000000-0000-4000-8000-000000000005",
            projectId,
            intentId,
            question: escalation.question,
            answer: "SQLite",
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
  await page.route(/\/api\/intents\/[0-9a-f-]+\/accept$/, (route) => {
    state.intentStatus = "accepted"
    return json(route, {
      ...intent,
      status: "accepted",
      acceptedAt: "2026-01-01T01:00:00.000Z",
    })
  })
  await page.route(/\/api\/intents\/[0-9a-f-]+\/overview$/, (route) =>
    json(route, {
      intent,
      project: { key: "alpha", name: "Alpha" },
      stages: [],
      activeJob: null,
      lastEvent: null,
      next: null,
    }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/messages(\?.*)?$/, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/memory$/, (route) =>
    json(route, { claims: [], decisions: [] }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/plan$/, (route) => json(route, plan))
  await page.route(/\/api\/intents\/[0-9a-f-]+\/spec\/versions$/, (route) =>
    json(route, { items: [] }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/evidence$/, (route) => json(route, emptyEvidence))
  await page.route(/\/api\/intents\/[0-9a-f-]+\/findings$/, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/spec$/, (route) => json(route, specBundle))
  await page.route(/\/api\/intents\/[0-9a-f-]+\/jobs$/, (route) =>
    json(route, { items: [], nextCursor: null }),
  )
  await page.route(/\/api\/intents\/[0-9a-f-]+\/?$/, (route) =>
    json(route, {
      intent: { ...intent, status: state.intentStatus },
      card: null,
      participants: [{ userId, name: user.name, avatarUrl: null, role: "owner" }],
      openEscalations: state.answerBody === null ? [escalation] : [],
    }),
  )
  await page.route("**/api/me/context*", (route) =>
    json(route, {
      user,
      activeProject: { key: "alpha", name: "Alpha", role },
      projects: [
        {
          ...project,
          role,
          counts: { intents: 1, members: 1, runners: 0, openEscalations: 1 },
        },
      ],
    }),
  )
  await page.route("**/api/today*", (route) =>
    json(route, {
      project: { key: "alpha", name: "Alpha", role },
      requiresYou: { escalations: [], awaitingAcceptance: [] },
      inMotion: [],
      runners: [],
      week: { days: [], total: 0 },
    }),
  )
  await page.route("**/api/intents*", (route) =>
    json(route, {
      items: state.created
        ? [
            {
              id: intent.id,
              project: { key: "alpha", name: "Alpha" },
              title: intent.title,
              status: state.intentStatus,
              priority: intent.priority,
              author: { userId, name: "Ada Lovelace", avatarUrl: null },
              stage: null,
              runner: null,
              activeSince: intent.createdAt,
              elapsedMs: 0,
              findings: { open: 0, blocking: 0 },
              diff: { files: 0, additions: 0, deletions: 0 },
              branch: null,
              commit: null,
              prUrl: null,
              createdAt: intent.createdAt,
              acceptedAt: null,
            },
          ]
        : [],
      nextCursor: null,
    }),
  )
  return state
}

const collectConsoleErrors = (page: Page): string[] => {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

test("signs in, creates an intent, answers the escalation, reads the four tabs and accepts on acceptance", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page)
  const state = await installApi(page, "owner", true)

  await page.goto("/login")
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible()

  await page.goto("/projects/alpha/intents")
  await expect(page).toHaveURL(/\/intents\?project=alpha/)
  await expect(page.getByRole("heading", { name: "Интенты", level: 1 })).toBeVisible()
  await page.locator("#main-content").getByRole("button", { name: "Новое намерение" }).click()
  await expect(page.getByRole("heading", { name: "Новый интент" })).toBeVisible()
  await page.getByLabel("Название").fill("Хранить интенты")
  await page.getByLabel("Намерение", { exact: true }).fill("Нужно хранить интенты и их историю.")
  await page.getByRole("button", { name: "Создать интент" }).click()
  await expect(
    page.locator("#main-content").getByRole("link", { name: "Хранить интенты" }),
  ).toBeVisible()
  await page
    .locator("#main-content")
    .getByRole("link", { name: "Хранить интенты" })
    .click()

  await expect(page.getByRole("heading", { name: "Хранить интенты" })).toBeVisible()
  await expect(page.getByText("Какую базу использовать?")).toBeVisible()
  await expect(page.getByText("Рекомендация")).toBeVisible()
  await page
    .getByRole("article", { name: "Какую базу использовать?" })
    .getByRole("button", { name: "Ответить" })
    .click()
  await page.getByRole("radio", { name: /SQLite/ }).check()
  await page.getByRole("dialog").getByRole("button", { name: "Ответить" }).click()
  await expect.poll(() => state.answerBody).not.toBeNull()
  expect(state.answerBody).toEqual({
    batchId: escalationId,
    answers: [{ escalationId, optionId: "sqlite" }],
  })

  await page.getByRole("tab", { name: "Обзор", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}$`))
  await expect(page.getByText("Что уже установлено")).toBeVisible()

  await page.getByRole("tab", { name: "Контекст", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/context$`))
  await expect(page.getByRole("region", { name: "Участники" })).toBeVisible()
  await expect(page.getByText("Владелец")).toBeVisible()

  await page.getByRole("tab", { name: "Исполнение", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/execution$`))
  await expect(page.locator('.p-intent-row[data-depth="1"]', { hasText: "Web UI" })).toBeVisible()

  await page.getByRole("tab", { name: "Приёмка", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/intents/${intentId}/acceptance$`))
  await expect(page.getByText("AC-1")).toBeVisible()
  await expect(page.getByText("src/intents.test.ts")).toBeVisible()
  await page.getByRole("button", { name: "Принять", exact: true }).click()
  await expect(page.getByText("Принят", { exact: true })).toBeVisible()
  expect(await page.locator('input[type="password"]').count()).toBe(0)

  expect(consoleErrors).toEqual([])
})

test("shows a viewer only read-only screens", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installApi(page, "viewer", true)

  await page.goto(`/intents/${intentId}`)
  await expect(page.getByRole("heading", { name: "Хранить интенты" })).toBeVisible()
  await expect(page.getByText("Какую базу использовать?")).toBeVisible()
  expect(await page.getByRole("button", { name: "Ответить" }).count()).toBe(0)
  expect(await page.getByLabel("Сообщение").count()).toBe(0)
  expect(await page.getByRole("button", { name: "Принять", exact: true }).count()).toBe(0)
  expect(await page.getByRole("button", { name: "Отменить интент" }).count()).toBe(0)

  await page.goto("/intents?project=alpha")
  await expect(
    page.getByText("Создавать интенты может редактор или владелец проекта."),
  ).toBeVisible()
  expect(await page.getByRole("button", { name: "Создать интент" }).count()).toBe(0)

  expect(consoleErrors).toEqual([])
})
