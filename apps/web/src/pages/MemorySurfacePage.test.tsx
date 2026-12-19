import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Claim, MemoryHealth } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { designWorkspace, meContext, member, project, user } from "../test/fixtures"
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

const alphaProject = {
  ...project,
  workspaceId: "00000000-0000-4000-8000-000000000010",
  workspaceKey: "platform",
}
const betaProject = {
  ...project,
  id: "00000000-0000-4000-8000-000000000012",
  key: "beta",
  name: "Beta",
  workspaceId: "00000000-0000-4000-8000-000000000010",
  workspaceKey: "platform",
}
const designProject = { ...betaProject, workspaceKey: "design" }

const contextFor = (role: "owner" | "editor" | "viewer") => ({
  ...meContext,
  activeProject: { ...meContext.activeProject, role },
  projects: meContext.projects.map((entry) =>
    entry.key === "alpha" ? { ...entry, role } : entry,
  ),
})

const baseRoutes = (
  role: "owner" | "editor" | "viewer" = "owner",
  projects = [alphaProject],
) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(contextFor(role)),
  "GET /api/projects": () => jsonResponse({ items: projects, nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () => jsonResponse({ items: [member(role)], nextCursor: null }),
  "GET /api/projects/alpha/sources": () => jsonResponse({ mode: "empty", paths: [] }),
  "GET /api/projects/alpha/study": () => jsonResponse(studyOverview),
  "GET /api/projects/alpha/memory/graph": () =>
    jsonResponse({ nodes: [], edges: [], updatedAt: "2026-11-26T10:00:00.000Z" }),
  "GET /api/workspaces/platform/memory": () => jsonResponse({ claims: [], decisions: [] }),
  "GET /api/workspaces/platform/memory/search": () => jsonResponse({ items: [], degraded: false }),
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

  it("shows the project breadcrumb, workspace eyebrow and memory purpose", async () => {
    renderMemory({ ...baseRoutes(), ...bundleRoutes([claim({})]) })

    expect(await screen.findByRole("heading", { name: "Память", level: 1 })).toBeInTheDocument()
    expect(await screen.findByText("Пространство: Платформа")).toBeInTheDocument()
    expect(screen.getByText("Решения, правила и проверенные факты.")).toBeInTheDocument()
    const crumbs = screen.getByRole("navigation", { name: "Навигационная цепочка" })
    expect(within(crumbs).getByRole("link", { name: "Память" })).toHaveAttribute(
      "href",
      "/memory",
    )
    expect(await within(crumbs).findByText("Alpha")).toBeInTheDocument()
    const scope = screen.getByRole("navigation", { name: "Область памяти" })
    expect(within(scope).getByRole("link", { name: "Все" })).toHaveAttribute(
      "href",
      "/memory?workspace=platform",
    )
    expect(await within(scope).findByRole("link", { name: "alpha" })).toHaveAttribute(
      "aria-current",
      "page",
    )
  })

  it("loads the workspace claim list from one workspace read and labels each row", async () => {
    const fetchMock = installApiMock({
      ...baseRoutes("owner", [alphaProject, betaProject]),
      "GET /api/workspaces/platform/memory": () =>
        jsonResponse({
          claims: [
            claim({ id: "alpha-claim", statement: "Alpha claim" }),
            claim({
              id: "beta-claim",
              projectId: betaProject.id,
              statement: "Beta claim",
            }),
          ],
          decisions: [],
        }),
    })
    renderApp("/memory")

    expect(await screen.findByRole("heading", { name: "Память", level: 1 })).toBeInTheDocument()
    expect(await screen.findByText("Пространство: Платформа")).toBeInTheDocument()
    expect(await screen.findByText("Alpha claim")).toBeInTheDocument()
    expect(await screen.findByText("Beta claim")).toBeInTheDocument()
    expect(screen.getByText("Alpha")).toBeInTheDocument()
    expect(screen.getByText("Beta")).toBeInTheDocument()
    expect(screen.queryByRole("navigation", { name: "Навигационная цепочка" })).toBeNull()

    const scope = screen.getByRole("navigation", { name: "Область памяти" })
    expect(within(scope).getByRole("link", { name: "Все" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    expect(within(scope).getByRole("link", { name: "alpha" })).toHaveAttribute(
      "href",
      "/memory?workspace=platform&project=alpha",
    )
    expect(within(scope).getByRole("link", { name: "beta" })).toHaveAttribute(
      "href",
      "/memory?workspace=platform&project=beta",
    )
    await waitFor(() => {
      const paths = fetchMock.mock.calls.map(([input]) =>
        new URL(String(input.url), "http://localhost").pathname,
      )
      expect(paths).toContain("/api/workspaces/platform/memory")
      expect(paths).not.toContain("/api/projects/alpha/memory/bundle")
      expect(paths).not.toContain("/api/projects/beta/memory/bundle")
    })
  })

  it("scopes the workspace memory list to the requested workspace", async () => {
    const fetchMock = installApiMock({
      ...baseRoutes("owner", [alphaProject, designProject]),
      "GET /api/workspaces/design/memory": () =>
        jsonResponse({ claims: [], decisions: [] }),
    })
    renderApp("/memory?workspace=design")

    expect(await screen.findByText("Пространство: Дизайн-система")).toBeInTheDocument()
    const scope = screen.getByRole("navigation", { name: "Область памяти" })
    expect(await within(scope).findByRole("link", { name: "beta" })).toBeInTheDocument()
    expect(within(scope).queryByRole("link", { name: "alpha" })).toBeNull()
    await waitFor(() => {
      const paths = fetchMock.mock.calls.map(([input]) =>
        new URL(String(input.url), "http://localhost").pathname,
      )
      expect(paths).toContain("/api/workspaces/design/memory")
      expect(paths).not.toContain("/api/workspaces/platform/memory")
    })
  })

  it.each(["/memory?project=alpha", "/memory?workspace=design&project=alpha"])(
    "ignores a project outside the workspace for %s and shows the workspace scope",
    async (path) => {
      const fetchMock = installApiMock({
        ...baseRoutes("owner", [alphaProject, designProject]),
        "GET /api/me/context": () =>
          jsonResponse({ ...meContext, activeWorkspace: designWorkspace }),
        "GET /api/workspaces/design/memory": () =>
          jsonResponse({
            claims: [
              claim({
                id: "beta-claim",
                projectId: designProject.id,
                statement: "Beta claim",
              }),
            ],
            decisions: [],
          }),
      })
      renderApp(path)

      expect(await screen.findByText("Пространство: Дизайн-система")).toBeInTheDocument()
      expect(await screen.findByText("Beta claim")).toBeInTheDocument()
      expect(screen.queryByRole("navigation", { name: "Навигационная цепочка" })).toBeNull()
      const scope = screen.getByRole("navigation", { name: "Область памяти" })
      expect(within(scope).getByRole("link", { name: "Все" })).toHaveAttribute(
        "aria-current",
        "page",
      )
      expect(within(scope).getByRole("link", { name: "Все" })).toHaveAttribute(
        "href",
        "/memory?workspace=design",
      )
      expect(within(scope).queryByRole("link", { name: "alpha" })).toBeNull()
      expect(await within(scope).findByRole("link", { name: "beta" })).not.toHaveAttribute(
        "aria-current",
      )
      await waitFor(() => {
        const paths = fetchMock.mock.calls.map(([input]) =>
          new URL(String(input.url), "http://localhost").pathname,
        )
        expect(paths).toContain("/api/workspaces/design/memory")
        expect(paths).not.toContain("/api/workspaces/platform/memory")
        expect(paths).not.toContain("/api/projects/alpha/memory/bundle")
        expect(paths).not.toContain("/api/projects/alpha")
      })
    },
  )

  it.each(["/memory?project=", "/memory?project=%20"])(
    "treats the blank project param of %s as the workspace view",
    async (path) => {
      installApiMock({
        ...baseRoutes(),
        ...bundleRoutes([claim({})]),
      })
      renderApp(path)

      expect(await screen.findByRole("heading", { name: "Память", level: 1 })).toBeInTheDocument()
      expect(await screen.findByText("Пространство: Платформа")).toBeInTheDocument()
      expect(screen.queryByRole("navigation", { name: "Навигационная цепочка" })).toBeNull()
    },
  )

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
    expect(await screen.findByText("The embedding cache returns a hit")).toBeInTheDocument()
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
    await screen.findByRole("heading", { name: "Память" })
    await screen.findByRole("navigation", { name: "Навигационная цепочка" })
    await waitFor(() => {
      expect(screen.getByText("Загрузка…")).toBeInTheDocument()
    })
    const loadingStatus = screen.getByText("Загрузка…").closest('[role="status"]')
    expect(loadingStatus).not.toBeNull()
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

    expect(await screen.findByText("The embedding cache returns a hit")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Поиск по памяти" })).toHaveAttribute(
      "data-surface-search",
    )
    expect(screen.getByRole("group", { name: "Тип" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Свежесть/ })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Свежесть" })).toBeInTheDocument()

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false })
    window.dispatchEvent(new Event("offline"))

    await waitFor(() => {
      expect(document.getElementById("live-connectivity")?.textContent).toBe(
        "Нет связи. Показаны последние загруженные данные.",
      )
    })
  })

  it("keeps the cached workspace claims when the project list refetch fails", async () => {
    let fail = false
    installApiMock({
      ...baseRoutes(),
      "GET /api/workspaces/platform/memory": () =>
        jsonResponse({ claims: [claim({})], decisions: [] }),
      "GET /api/projects": () =>
        fail
          ? Promise.reject(new Error("offline"))
          : jsonResponse({ items: [alphaProject], nextCursor: null }),
    })
    const view = renderApp("/memory")

    expect(await screen.findByText("The embedding cache returns a hit")).toBeInTheDocument()
    fail = true
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: ["projects"] })
    })

    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.getByText("The embedding cache returns a hit")).toBeInTheDocument()
  })
})
