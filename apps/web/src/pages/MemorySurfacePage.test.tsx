import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Claim, MemoryHealth } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { member, project, user } from "../test/fixtures"
import { renderApp } from "../test/render"

const claim = (over: Partial<Claim>): Claim => ({
  id: "claim-1",
  projectId: project.id,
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
  ...over,
})

const healthy: MemoryHealth = {
  degraded: false,
  services: [
    { service: "falkordb", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
    { service: "qdrant", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
    { service: "ollama", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
  ],
}

const studyOverview = {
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
  user,
  activeProject: { key: "alpha", name: "Alpha", role },
  projects: [
    {
      id: project.id,
      key: "alpha",
      name: "Alpha",
      role,
      counts: { intents: 1, members: 2, runners: 0, openEscalations: 0 },
    },
  ],
})

const baseRoutes = (role: "owner" | "editor" | "viewer" = "owner") => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(contextFor(role)),
  "GET /api/projects": () => jsonResponse({ items: [], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () => jsonResponse({ items: [member(role)], nextCursor: null }),
  "GET /api/projects/alpha/sources": () => jsonResponse({ mode: "empty", paths: [] }),
  "GET /api/projects/alpha/study": () => jsonResponse(studyOverview),
  "GET /api/projects/alpha/memory/graph": () =>
    jsonResponse({ nodes: [], edges: [], updatedAt: "2026-11-26T10:00:00.000Z" }),
  "GET /api/memory/health": () => jsonResponse(healthy),
})

const bundleRoutes = (claims: Claim[], decisions: unknown[] = []) => ({
  "GET /api/projects/alpha/memory/bundle": () => jsonResponse({ claims, decisions }),
})

const renderMemory = (routes: Record<string, () => Response | Promise<Response>>) => {
  installApiMock(routes)
  return renderApp("/memory?project=alpha")
}

describe("MemorySurfacePage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true })
    window.dispatchEvent(new Event("online"))
  })

  afterEach(() => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true })
    window.dispatchEvent(new Event("online"))
  })

  it("shows the project breadcrumb and heading on the project memory", async () => {
    renderMemory({ ...baseRoutes(), ...bundleRoutes([claim({})]) })

    expect(await screen.findByRole("heading", { name: "Alpha", level: 1 })).toBeInTheDocument()
    const crumbs = screen.getByRole("navigation", { name: "Навигационная цепочка" })
    expect(within(crumbs).getByRole("link", { name: "Память" })).toHaveAttribute(
      "href",
      "/memory",
    )
    expect(within(crumbs).getByText("Alpha")).toBeInTheDocument()
  })

  it.each(["/memory?project=", "/memory?project=%20"])(
    "treats the blank project param of %s as the memory entry",
    async (path) => {
      installApiMock({
        "GET /api/auth/me": () => jsonResponse(user),
        "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
      })
      renderApp(path)

      expect(await screen.findByRole("heading", { name: "Память", level: 1 })).toBeInTheDocument()
      expect(await screen.findByRole("link", { name: "Alpha" })).toBeInTheDocument()
    },
  )

  it("lists projects as intent rows that open the project memory", async () => {
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
    })
    renderApp("/memory")

    const link = await screen.findByRole("link", { name: "Alpha" })
    expect(link).toHaveAttribute("href", "/memory?project=alpha")
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(1)
    expect(screen.getByText("alpha")).toBeInTheDocument()
  })

  it("degrades honestly with a reason", async () => {
    const degraded = renderMemory({
      ...baseRoutes(),
      ...bundleRoutes([claim({})]),
      "GET /api/memory/health": () =>
        jsonResponse({
          degraded: true,
          services: [
            { service: "falkordb", ok: false, since: "2026-11-26T10:00:00.000Z", error: "Error" },
            { service: "qdrant", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
            { service: "ollama", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
          ],
        }),
    })

    const banner = await screen.findByText("Память работает в упрощённом режиме: FalkorDB")
    expect(banner.closest('[role="status"]')).not.toBeNull()
    expect(screen.getByText("The embedding cache returns a hit")).toBeInTheDocument()
    degraded.unmount()

    renderMemory({ ...baseRoutes(), ...bundleRoutes([claim({})]) })
    expect(await screen.findByText("The embedding cache returns a hit")).toBeInTheDocument()
    expect(screen.queryByText(/упрощённом режиме/)).toBeNull()
  })

  it("keeps cached data and offers a refresh offline", async () => {
    const fetchMock = installApiMock({
      ...baseRoutes(),
      ...bundleRoutes([claim({})]),
    })
    renderApp("/memory?project=alpha")
    expect(await screen.findByText("The embedding cache returns a hit")).toBeInTheDocument()

    const calls = (path: string): number =>
      fetchMock.mock.calls.filter(([input]) => String(input.url).includes(path)).length
    expect(calls("/memory/bundle")).toBe(1)
    expect(calls("/memory/graph")).toBe(1)
    expect(calls("/memory/health")).toBe(1)

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false })
    window.dispatchEvent(new Event("offline"))

    expect(
      (await screen.findAllByText("Нет связи. Показаны последние загруженные данные.")).length,
    ).toBeGreaterThan(0)
    expect(screen.getByText("The embedding cache returns a hit")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Обновить" }))
    await waitFor(
      () => {
        expect(calls("/memory/bundle")).toBe(2)
        expect(calls("/memory/graph")).toBe(2)
        expect(calls("/memory/health")).toBe(2)
      },
      { timeout: 3000 },
    )
  })

  it("shows the viewer read-only hint without mutation controls", async () => {
    const viewer = renderMemory({
      ...baseRoutes("viewer"),
      ...bundleRoutes([claim({})]),
    })
    expect(await screen.findByText("Только чтение и поиск")).toBeInTheDocument()
    expect(screen.getByText("The embedding cache returns a hit")).toBeInTheDocument()
    expect(screen.queryByText(/изменить|удалить|проверить/)).toBeNull()
    viewer.unmount()

    renderMemory({
      ...baseRoutes("owner"),
      ...bundleRoutes([claim({})]),
    })
    expect(await screen.findByText("The embedding cache returns a hit")).toBeInTheDocument()
    expect(screen.queryByText("Только чтение и поиск")).toBeNull()
  })

  it("renders loading, empty and error states", async () => {
    let resolveBundle: (response: Response) => void = () => undefined
    const loading = renderMemory({
      ...baseRoutes(),
      "GET /api/projects/alpha/memory/bundle": () =>
        new Promise<Response>((resolve) => {
          resolveBundle = resolve
        }),
    })
    await screen.findByRole("heading", { name: "Alpha" })
    expect(await screen.findByText("Загрузка…")).toBeInTheDocument()
    const loadingStatus = screen.getByText("Загрузка…").closest('[role="status"]')
    expect(loadingStatus).not.toBeNull()
    expect(loadingStatus?.querySelector(".p-skeleton-group")).not.toBeNull()
    await waitFor(() => {
      expect(document.querySelector(".p-skeleton-group")).not.toBeNull()
    })
    resolveBundle(jsonResponse({ claims: [], decisions: [] }))
    expect(await screen.findByText("Память пуста.")).toBeInTheDocument()
    expect(screen.getByText("Решения появятся после первой приёмки.")).toBeInTheDocument()
    loading.unmount()

    const fetchMock = installApiMock({
      ...baseRoutes(),
      "GET /api/projects/alpha/memory/bundle": () =>
        jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    renderApp("/memory?project=alpha")
    expect(
      await screen.findByText("Не получилось загрузить. Данные не потеряны — попробуйте ещё раз."),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }))
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.filter(([input]) => String(input.url).includes("/memory/bundle")).length,
      ).toBe(2)
    })
  })

  it("keeps controls named and announces connectivity", async () => {
    renderMemory({
      ...baseRoutes(),
      ...bundleRoutes([claim({ status: "fresh" })]),
    })

    expect(await screen.findByText("Свежо")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Поиск по памяти" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Тип/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Свежесть/ })).toBeInTheDocument()

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false })
    window.dispatchEvent(new Event("offline"))

    await waitFor(() => {
      expect(document.getElementById("live-connectivity")?.textContent).toBe(
        "Нет связи. Показаны последние загруженные данные.",
      )
    })
  })

  it("keeps the cached project list when a refetch fails", async () => {
    await i18n.changeLanguage("ru")
    let fail = false
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/projects": () =>
        fail ? Promise.reject(new Error("offline")) : jsonResponse({ items: [project], nextCursor: null }),
    })
    const view = renderApp("/memory")

    expect(await screen.findByText("Alpha")).toBeInTheDocument()
    fail = true
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: ["projects"] })
    })

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByText("Alpha")).toBeInTheDocument()
  })
})
