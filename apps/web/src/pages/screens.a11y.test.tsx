import { describe, expect, it } from "vitest"
import { configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  acceptanceEvidence,
  adminMeContext,
  adminUser,
  agentList,
  alphaContextProject,
  betaContextProject,
  intentDetail,
  intentId,
  intentMemory,
  intentMessageList,
  intentOverview,
  intentSummary,
  meContext,
  member,
  planWithTasks,
  project,
  queueView,
  reactSkill,
  runnerGroupList,
  runnerList,
  runnerSummaryList,
  skill,
  specBundle,
  specVersionList,
  today,
  user,
  workflowList,
  workView,
} from "../test/fixtures"
import { renderApp } from "../test/render"

configure({ asyncUtilTimeout: 5_000 })

const workspaceDetail = {
  id: "00000000-0000-4000-8000-0000000000a1",
  key: "platform",
  name: "Платформа",
  reservedInteractiveShare: 50,
  createdAt: "2026-01-01T00:00:00.000Z",
  role: "owner",
  counts: { projects: 1, members: 1 },
}

const activeNotification = {
  id: `intent:${intentId}`,
  kind: "escalation",
  title: "Какую базу использовать?",
  intentId,
  questionId: "00000000-0000-4000-8000-000000000004",
  questionCount: 2,
  taskId: null,
  runnerId: null,
  projectKeys: ["alpha"],
  createdAt: "2026-01-01T00:00:00.000Z",
  ageMs: 120_000,
  notificationIds: ["00000000-0000-4000-8000-000000000601"],
}

const appRoutes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () =>
    jsonResponse({
      ...meContext,
      projects: [alphaContextProject, betaContextProject],
    }),
  "GET /api/workspaces/platform": () => jsonResponse(workspaceDetail),
  "GET /api/workspaces/platform/members": () =>
    jsonResponse({ items: [member("owner")], nextCursor: null }),
  "GET /api/workspaces/platform/invitations": () => jsonResponse({ items: [] }),
  "GET /api/workspaces/platform/notifications/active": () =>
    jsonResponse({
      items: [activeNotification],
      total: 1,
      generatedAt: "2026-01-01T00:00:00.000Z",
    }),
  "GET /api/projects": () => jsonResponse({ items: [], nextCursor: null }),
  "GET /api/today": () => jsonResponse(today),
  "GET /api/workspaces/platform/work": () => jsonResponse(workView),
  "GET /api/workspaces/platform/queue": () => jsonResponse(queueView),
  "GET /api/notifications": () =>
    jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
  "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
  "GET /api/intents": () => jsonResponse({ items: [intentSummary], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("owner")], nextCursor: null }),
  "GET /api/runners": () => jsonResponse(runnerList),
  "GET /api/projects/alpha/runners": () => jsonResponse(runnerSummaryList),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/spec/versions`]: () => jsonResponse(specVersionList),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(acceptanceEvidence),
  [`GET /api/intents/${intentId}/memory`]: () => jsonResponse(intentMemory),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planWithTasks),
  [`GET /api/intents/${intentId}/runner-groups`]: () => jsonResponse(runnerGroupList),
  "GET /api/workflows": () => jsonResponse(workflowList),
  "GET /api/search": () =>
    jsonResponse({
      query: "alp",
      projects: [],
      intents: [],
      runners: [],
      memory: [],
      total: 0,
    }),
}

const accessibleName = (element: Element): string => {
  const ariaLabel = element.getAttribute("aria-label")
  if (ariaLabel !== null && ariaLabel.trim() !== "") return ariaLabel.trim()
  const labelledBy = element.getAttribute("aria-labelledby")
  if (labelledBy !== null) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim()
    if (text !== "") return text
  }
  if (element.id !== "") {
    const label = Array.from(document.querySelectorAll("label")).find(
      (entry) => entry.htmlFor === element.id,
    )
    const labelText = (label?.textContent ?? "").trim()
    if (labelText !== "") return labelText
  }
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    if (element.labels !== null && element.labels.length > 0) return "label"
    return (element.getAttribute("placeholder") ?? element.getAttribute("title") ?? "").trim()
  }
  const text = (element.textContent ?? "").trim()
  if (text !== "") return text
  return (element.getAttribute("title") ?? "").trim()
}

const routes: ReadonlyArray<{ path: string; heading: string; dialog?: string }> = [
  { path: "/work", heading: "Работа" },
  { path: "/projects", heading: "Проекты" },
  { path: "/projects/alpha", heading: "Alpha" },
  { path: "/projects/alpha/members", heading: "Alpha" },
  { path: "/projects/alpha/settings", heading: "Alpha" },
  { path: "/projects/alpha/runners", heading: "Alpha" },
  { path: "/runners", heading: "Runner’ы" },
  { path: "/workspace", heading: "Пространство «Платформа»" },
  { path: "/notifications", heading: "Журнал" },
  { path: `/intents/${intentId}`, heading: "Хранить интенты" },
  { path: `/intents/${intentId}?panel=plan`, heading: "Хранить интенты", dialog: "План" },
  {
    path: `/intents/${intentId}?panel=execution&task=web-ui`,
    heading: "Хранить интенты",
    dialog: "Исполнение",
  },
  {
    path: `/intents/${intentId}?panel=acceptance`,
    heading: "Хранить интенты",
    dialog: "Приёмка",
  },
  { path: "/agents", heading: "Команда агентов" },
  { path: "/invite", heading: "Приглашение" },
  { path: "/cli", heading: "CLI" },
]

describe("owned surfaces", () => {
  it("renders one h1 and named controls on every owned surface", async () => {
    await i18n.changeLanguage("ru")

    for (const route of routes) {
      installApiMock(appRoutes)
      const view = renderApp(route.path)
      if (route.dialog === undefined) {
        await screen.findByRole("heading", { name: route.heading, level: 1 })
      } else {
        await screen.findByRole("dialog", { name: route.dialog })
        expect(document.querySelector("h1")?.textContent).toBe(route.heading)
      }
      await waitFor(() => {
        expect(document.querySelectorAll("h1")).toHaveLength(1)
        expect(document.getElementById("main-content")?.tagName).toBe("MAIN")
      })

      if (route.path === `/intents/${intentId}`) {
        const rail = await screen.findByRole("progressbar", { name: "Прогресс по стадиям" })
        expect(rail).toHaveAttribute("aria-valuemax", "8")
      }

      if (route.path === "/projects/alpha/members") {
        await screen.findByText("Доступ наследуется от пространства.")
      }

      const controls = [
        ...document.querySelectorAll("button, a[href], input, select, textarea"),
      ].filter((element) => element.getAttribute("aria-hidden") !== "true")
      for (const control of controls) {
        expect(accessibleName(control), `${route.path}: unnamed ${control.tagName}`).not.toBe("")
      }
      view.unmount()
    }
  })

  it("renders the grouped bell row with named controls", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(appRoutes)
    const user = userEvent.setup()
    const view = renderApp("/work")
    await screen.findByRole("heading", { name: "Работа", level: 1 })

    await user.click(screen.getByRole("button", { name: /Уведомления/ }))
    const popover = await screen.findByRole("dialog", { name: /Уведомления/ })

    const row = within(popover).getByRole("link", { name: /Какую базу использовать\?/ })
    expect(row).toHaveAttribute("href", `/intents/${intentId}?q=${activeNotification.questionId}`)
    expect(within(popover).getByText("2 вопроса")).toBeInTheDocument()
    expect(within(popover).getByRole("link", { name: /^Все/ })).toHaveAttribute(
      "href",
      "/notifications",
    )

    const controls = [
      ...popover.querySelectorAll("button, a[href], input, select, textarea"),
    ].filter((element) => element.getAttribute("aria-hidden") !== "true")
    for (const control of controls) {
      expect(accessibleName(control), `unnamed ${control.tagName} in the bell`).not.toBe("")
    }
    view.unmount()
  })

  it("renders the admin catalogue with one h1 and named controls", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...appRoutes,
      "GET /api/auth/me": () => jsonResponse(adminUser),
      "GET /api/me/context": () => jsonResponse(adminMeContext),
      "GET /api/admin/agents": () => jsonResponse(agentList),
      "GET /api/admin/skills": () =>
        jsonResponse({ items: [skill, reactSkill], nextCursor: null }),
    })
    const view = renderApp("/agents")

    await screen.findByRole("heading", { name: "Команда агентов", level: 1 })
    await screen.findByText("Java dev")
    expect(document.querySelectorAll("h1")).toHaveLength(1)

    const controls = [...document.querySelectorAll("button, a[href], input, select, textarea")].filter(
      (element) => element.getAttribute("aria-hidden") !== "true",
    )
    for (const control of controls) {
      expect(accessibleName(control), `unnamed ${control.tagName}`).not.toBe("")
    }
    view.unmount()
  })
})

