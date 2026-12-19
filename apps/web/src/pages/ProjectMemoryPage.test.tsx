import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StudyOverview } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { intentDetail, intentId, meContext, member, project, user } from "../test/fixtures"
import { renderApp } from "../test/render"

const claim = {
  id: "claim-1",
  projectId: project.id,
  intentId: null,
  key: "runner-prerequisite",
  statement: "The runbook names bubblewrap as a runner prerequisite",
  probe: { type: "test", spec: "test/memory-read.test.ts" },
  expected: "the probe passes",
  status: "stale",
  codeRef: { path: "apps/api/src/memory/search.ts", symbol: "search", blobSha: "sha-fresh" },
  verifiedBy: "runner-1",
  verifiedAt: "2026-11-26T10:00:00.000Z",
  commit: "commit-a",
  blobSha: "sha-fresh",
  createdAt: "2026-11-26T10:00:00.000Z",
  updatedAt: "2026-11-26T10:00:00.000Z",
}

const studyOverview: StudyOverview = {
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
}

const contextFor = (role: "owner" | "editor" | "viewer") => ({
  ...meContext,
  user,
  activeProject: { ...meContext.activeProject, role },
  projects: meContext.projects.map((entry) =>
    entry.key === "alpha" ? { ...entry, role } : entry,
  ),
})

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(contextFor("editor")),
  "GET /api/projects": () =>
    jsonResponse({
      items: [
        {
          ...project,
          workspaceId: "00000000-0000-4000-8000-000000000010",
          workspaceKey: "platform",
        },
      ],
      nextCursor: null,
    }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("editor")], nextCursor: null }),
  "GET /api/projects/alpha/memory/bundle": () => jsonResponse({ claims: [claim], decisions: [] }),
  "GET /api/projects/alpha/sources": () => jsonResponse({ mode: "empty", paths: [] }),
  "GET /api/projects/alpha/study": () => jsonResponse(studyOverview),
  "GET /api/projects/alpha/memory/graph": () =>
    jsonResponse({ nodes: [], edges: [], updatedAt: "2026-11-26T10:00:00.000Z" }),
  "GET /api/memory/health": () =>
    jsonResponse({
      degraded: false,
      services: [
        { service: "falkordb", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
        { service: "qdrant", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
        { service: "ollama", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
      ],
    }),
}

describe("ProjectMemoryPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  afterEach(() => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true })
    fireEvent(window, new Event("online"))
  })

  it("shows the project claims with their freshness and source", async () => {
    installApiMock(routes)
    renderApp("/projects/alpha/memory")

    expect(
      await screen.findByText("The runbook names bubblewrap as a runner prerequisite"),
    ).toBeInTheDocument()
    expect(screen.getAllByText("Устарело").length).toBeGreaterThan(0)
    expect(screen.getByText("apps/api/src/memory/search.ts")).toBeInTheDocument()
    expect(screen.getByText("Почему так")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Память", level: 1 })).toBeInTheDocument()
    const crumbs = screen.getByRole("navigation", { name: "Навигационная цепочка" })
    expect(within(crumbs).getByRole("link", { name: "Память" })).toHaveAttribute(
      "href",
      "/memory",
    )
    expect(within(crumbs).getByText("Alpha")).toBeInTheDocument()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(1)
  })

  it("owns the graph section title once", async () => {
    installApiMock(routes)
    renderApp("/projects/alpha/memory")

    await screen.findByRole("heading", { name: "Граф связей" })
    await waitFor(() => expect(document.querySelector(".p-memory-graph")).not.toBeNull())
    expect(screen.getAllByRole("heading", { name: "Граф связей" })).toHaveLength(1)
    expect(screen.getByRole("region", { name: "Граф связей" })).toBeInTheDocument()
  })

  it("hides the study refresh control from a viewer and shows it to an editor", async () => {
    const available = { ...studyOverview, canRefresh: true, refreshBlockedBy: [] }
    installApiMock({
      ...routes,
      "GET /api/me/context": () => jsonResponse(contextFor("viewer")),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("viewer")], nextCursor: null }),
      "GET /api/projects/alpha/study": () => jsonResponse(available),
    })

    const viewer = renderApp("/projects/alpha/memory")
    expect(await screen.findByText("Ещё не запускалось")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Обновить изучение" })).toBeNull()

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false })
    fireEvent(window, new Event("offline"))
    expect(await screen.findByRole("button", { name: "Обновить" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Обновить изучение" })).toBeNull()

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true })
    fireEvent(window, new Event("online"))
    viewer.unmount()
    installApiMock({
      ...routes,
      "GET /api/projects/alpha/study": () => jsonResponse(available),
    })

    renderApp("/projects/alpha/memory")
    await screen.findByText("Ещё не запускалось")
    expect(await screen.findByRole("button", { name: "Обновить изучение" })).toBeEnabled()
  })

  it("disables the study refresh control and lists every missing condition", async () => {
    installApiMock({
      ...routes,
      "GET /api/projects/alpha/study": () =>
        jsonResponse({
          ...studyOverview,
          run: {
            intentId: "00000000-0000-4000-8000-000000000031",
            intentStatus: "building",
            state: "researching",
            stage: { kind: "research", status: "running" },
            reason: null,
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          canRefresh: false,
          refreshBlockedBy: ["no_runner", "no_source", "study_running"],
        }),
    })

    renderApp("/projects/alpha/memory")
    await screen.findByText("Изучает репозиторий")
    expect(await screen.findByRole("button", { name: "Обновить изучение" })).toBeDisabled()
    const reasons = screen.getByRole("list", { name: "Обновление изучения недоступно:" })
    expect(within(reasons).getByText("Нет подключённого runner’а")).toBeInTheDocument()
    expect(within(reasons).getByText("Источники не настроены")).toBeInTheDocument()
    expect(within(reasons).getByText("Изучение уже выполняется")).toBeInTheDocument()
    expect(within(reasons).getAllByRole("listitem")).toHaveLength(3)
  })

  it("starts a study refresh and invalidates the study, intent and memory queries", async () => {
    const userInteraction = userEvent.setup()
    let currentStudy: StudyOverview = {
      ...studyOverview,
      canRefresh: true,
      refreshBlockedBy: [],
    }
    const refreshed: StudyOverview = {
      ...studyOverview,
      run: {
        intentId: "00000000-0000-4000-8000-000000000031",
        intentStatus: "clarifying",
        state: "researching",
        stage: { kind: "research", status: "pending" },
        reason: null,
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
      canRefresh: false,
      refreshBlockedBy: ["study_running"],
    }
    let resolveRefresh: (response: Response) => void = () => undefined
    installApiMock({
      ...routes,
      "GET /api/projects/alpha/study": () => jsonResponse(currentStudy),
      "POST /api/projects/alpha/study/refresh": () =>
        new Promise<Response>((resolve) => {
          resolveRefresh = resolve
        }),
    })
    const view = renderApp("/projects/alpha/memory")
    await screen.findByText("Ещё не запускалось")
    const button = await screen.findByRole("button", { name: "Обновить изучение" })
    expect(button).toBeEnabled()
    const invalidate = vi.spyOn(view.queryClient, "invalidateQueries")

    await userInteraction.click(button)
    expect(button).toBeDisabled()
    currentStudy = refreshed
    resolveRefresh(jsonResponse({ intent: intentDetail.intent, overview: refreshed }))

    expect(await screen.findByText("Изучает репозиторий")).toBeInTheDocument()
    expect(screen.getByText("Изучение уже выполняется")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Обновить изучение" })).toBeDisabled()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["study"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["intents"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["memory"] })
  })

  it("saves a narrowed source set across a reload and defaults an older project to the whole repository", async () => {
    const userInteraction = userEvent.setup()
    type Sources = { mode: "whole" | "paths" | "empty"; paths: string[] }
    let saved: Sources = { mode: "whole", paths: [] }
    const bodies: Array<{ paths: string[] | null }> = []
    installApiMock({
      ...routes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "https://example.com/acme/alpha.git" }),
      "GET /api/projects/alpha/sources": () => jsonResponse(saved),
      "PUT /api/projects/alpha/sources": async (request) => {
        const body = (await request.json()) as { paths: string[] | null }
        bodies.push(body)
        saved =
          body.paths === null
            ? { mode: "whole", paths: [] }
            : { mode: body.paths.length === 0 ? "empty" : "paths", paths: body.paths }
        return jsonResponse(saved)
      },
    })

    const first = renderApp("/projects/alpha/memory")
    expect(await screen.findByText("Весь репозиторий")).toBeInTheDocument()

    await userInteraction.type(screen.getByLabelText("Путь в репозитории"), " docs ")
    await userInteraction.click(screen.getByRole("button", { name: "Добавить" }))
    expect(screen.getByText("docs")).toBeInTheDocument()
    await userInteraction.click(screen.getByRole("button", { name: "Сохранить источники" }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Сохранить источники" })).toBeDisabled(),
    )
    expect(bodies).toEqual([{ paths: ["docs"] }])
    first.unmount()

    renderApp("/projects/alpha/memory")
    expect(await screen.findByText("docs")).toBeInTheDocument()
    expect(screen.getByText("Выбранные пути: 1")).toBeInTheDocument()
  })

  it("removes every selected path, saves an empty source set and resets to the whole repository", async () => {
    const userInteraction = userEvent.setup()
    type Sources = { mode: "whole" | "paths" | "empty"; paths: string[] }
    let saved: Sources = { mode: "paths", paths: ["README.md", "docs"] }
    const bodies: Array<{ paths: string[] | null }> = []
    installApiMock({
      ...routes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "https://example.com/acme/alpha.git" }),
      "GET /api/projects/alpha/sources": () => jsonResponse(saved),
      "PUT /api/projects/alpha/sources": async (request) => {
        const body = (await request.json()) as { paths: string[] | null }
        bodies.push(body)
        saved =
          body.paths === null
            ? { mode: "whole", paths: [] }
            : { mode: body.paths.length === 0 ? "empty" : "paths", paths: body.paths }
        return jsonResponse(saved)
      },
    })

    renderApp("/projects/alpha/memory")
    expect(await screen.findByText("Выбранные пути: 2")).toBeInTheDocument()
    await userInteraction.click(screen.getByRole("button", { name: "Удалить README.md" }))
    await userInteraction.click(screen.getByRole("button", { name: "Удалить docs" }))
    expect(screen.getByText("Набор источников пуст")).toBeInTheDocument()
    await userInteraction.click(screen.getByRole("button", { name: "Сохранить источники" }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Сохранить источники" })).toBeDisabled(),
    )
    expect(bodies).toEqual([{ paths: [] }])

    await userInteraction.click(
      screen.getByRole("button", { name: "Использовать весь репозиторий" }),
    )
    expect(await screen.findByText("Весь репозиторий")).toBeInTheDocument()
    expect(bodies).toEqual([{ paths: [] }, { paths: null }])
  })

  it("invalidates the source set and study queries so the refresh reasons update", async () => {
    const userInteraction = userEvent.setup()
    type Sources = { mode: "whole" | "paths" | "empty"; paths: string[] }
    let saved: Sources = { mode: "empty", paths: [] }
    installApiMock({
      ...routes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "https://example.com/acme/alpha.git" }),
      "GET /api/projects/alpha/sources": () => jsonResponse(saved),
      "PUT /api/projects/alpha/sources": async (request) => {
        const body = (await request.json()) as { paths: string[] | null }
        saved = { mode: body.paths?.length ? "paths" : "empty", paths: body.paths ?? [] }
        return jsonResponse(saved)
      },
      "GET /api/projects/alpha/study": () =>
        jsonResponse({
          ...studyOverview,
          sources: saved,
          refreshBlockedBy: saved.mode === "empty" ? ["no_runner", "no_source"] : ["no_runner"],
        }),
    })

    const view = renderApp("/projects/alpha/memory")
    expect(await screen.findByText("Набор источников пуст")).toBeInTheDocument()
    const initialReasons = screen.getByRole("list", { name: "Обновление изучения недоступно:" })
    expect(within(initialReasons).getByText("Источники не настроены")).toBeInTheDocument()
    const invalidate = vi.spyOn(view.queryClient, "invalidateQueries")

    await userInteraction.type(screen.getByLabelText("Путь в репозитории"), "docs")
    await userInteraction.click(screen.getByRole("button", { name: "Добавить" }))
    await userInteraction.click(screen.getByRole("button", { name: "Сохранить источники" }))

    await waitFor(() => {
      const reasons = screen.getByRole("list", { name: "Обновление изучения недоступно:" })
      expect(within(reasons).queryByText("Источники не настроены")).toBeNull()
      expect(within(reasons).getByText("Нет подключённого runner’а")).toBeInTheDocument()
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects", "sources", "alpha"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["study"] })
  })

  it("shows the server validation message when saving an invalid path is rejected", async () => {
    const userInteraction = userEvent.setup()
    installApiMock({
      ...routes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "https://example.com/acme/alpha.git" }),
      "GET /api/projects/alpha/sources": () => jsonResponse({ mode: "whole", paths: [] }),
      "PUT /api/projects/alpha/sources": () =>
        jsonResponse({ code: "VALIDATION", message: "Validation failed" }, 400),
    })

    renderApp("/projects/alpha/memory")
    expect(await screen.findByText("Весь репозиторий")).toBeInTheDocument()
    const input = screen.getByLabelText("Путь в репозитории")
    await userInteraction.type(input, "   ")
    await userInteraction.click(screen.getByRole("button", { name: "Добавить" }))
    expect(
      screen.getByText(
        "Укажите относительный путь без ведущего слэша, сегмента .. и обратной косой черты.",
      ),
    ).toBeInTheDocument()

    await userInteraction.clear(input)
    await userInteraction.type(input, "docs")
    await userInteraction.click(screen.getByRole("button", { name: "Добавить" }))
    await userInteraction.click(screen.getByRole("button", { name: "Сохранить источники" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Validation failed")
  })

  it("shows the study refresh control when the current user is not on the first members page", async () => {
    installApiMock({
      ...routes,
      "GET /api/me/context": () => jsonResponse(contextFor("editor")),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({
          items: Array.from({ length: 50 }, (_, index) => ({
            ...member("viewer"),
            userId: `00000000-0000-4000-8000-${String(index + 100).padStart(12, "0")}`,
          })),
          nextCursor: "cursor-page-2",
        }),
      "GET /api/projects/alpha/study": () =>
        jsonResponse({ ...studyOverview, canRefresh: true, refreshBlockedBy: [] }),
    })

    renderApp("/projects/alpha/memory")
    await screen.findByText("Ещё не запускалось")
    expect(await screen.findByRole("button", { name: "Обновить изучение" })).toBeEnabled()
  })

  it("shows the source set read-only to a viewer", async () => {
    installApiMock({
      ...routes,
      "GET /api/me/context": () => jsonResponse(contextFor("viewer")),
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "https://example.com/acme/alpha.git" }),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("viewer")], nextCursor: null }),
      "GET /api/projects/alpha/sources": () =>
        jsonResponse({ mode: "paths", paths: ["docs"] }),
    })

    renderApp("/projects/alpha/memory")
    expect(await screen.findByText("docs")).toBeInTheDocument()
    expect(screen.getByText("Выбранные пути: 1")).toBeInTheDocument()
    expect(screen.queryByRole("textbox", { name: "Путь в репозитории" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Добавить" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Сохранить источники" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Использовать весь репозиторий" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Удалить docs" })).toBeNull()
  })

  it("shows the study refresh control to an owner beyond the first members page", async () => {
    const available = { ...studyOverview, canRefresh: true, refreshBlockedBy: [] }
    const manyViewers = Array.from({ length: 50 }, (_, index) => ({
      ...member("viewer"),
      userId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      email: `viewer-${index}@example.com`,
    }))
    installApiMock({
      ...routes,
      "GET /api/me/context": () => jsonResponse(contextFor("owner")),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: manyViewers, nextCursor: "cursor-page-2" }),
      "GET /api/projects/alpha/study": () => jsonResponse(available),
    })

    renderApp("/projects/alpha/memory")
    await screen.findByText("Ещё не запускалось")
    expect(await screen.findByRole("button", { name: "Обновить изучение" })).toBeEnabled()
  })

  it("shows the claim date, the source link and the freshness legend", async () => {
    installApiMock({
      ...routes,
      "GET /api/projects/alpha/memory/bundle": () =>
        jsonResponse({
          claims: [{ ...claim, intentId }],
          decisions: [],
        }),
    })
    renderApp("/projects/alpha/memory")

    expect(await screen.findByRole("heading", { name: "Утверждения" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Свежесть" })).toBeInTheDocument()
    expect(
      await screen.findByRole("link", { name: "apps/api/src/memory/search.ts" }),
    ).toHaveAttribute("href", `/intents/${intentId}`)
    expect(
      document.querySelector('time[datetime="2026-11-26T10:00:00.000Z"]'),
    ).not.toBeNull()
  })
})
