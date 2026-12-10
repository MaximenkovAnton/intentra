import { QueryClientProvider } from "@tanstack/react-query"
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router"
import { render, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { ChannelSettings } from "@intentra/contracts"
import { ApiRequestError } from "./api/errors"
import { i18n } from "./i18n"
import { MotionProvider } from "./motion/MotionProvider"
import { READ_CACHE_BUSTER } from "./pwa/cacheNames"
import { createReadCache } from "./pwa/readCache"
import type { ReadCacheStorage } from "./pwa/readCache"
import { createAppRouter } from "./router"
import { ThemeProvider } from "./theme/ThemeProvider"
import { installApiMock, jsonResponse } from "./test/apiMock"
import {
  buildEvidence,
  intentDetail,
  intentId,
  intentMessageList,
  intentOverview,
  intentSummary,
  member,
  meContext,
  project,
  specBundle,
  specVersionList,
  today,
  user,
} from "./test/fixtures"
import { createTestQueryClient, renderApp } from "./test/render"

const planFixture = {
  tasks: [
    {
      id: "web-ui",
      title: "Web UI",
      spec: "Все экраны §10.",
      dependsOn: [],
      paths: ["apps/web/src"],
      acceptance: ["AC-1"],
      reviewLens: "test-reviewer",
    },
  ],
}

const contextFor = (role: "owner" | "editor" | "viewer") => ({
  ...meContext,
  activeProject: { ...meContext.activeProject, role },
  projects: meContext.projects.map((entry) =>
    entry.key === "alpha" ? { ...entry, role } : entry,
  ),
})

const channelSettings: ChannelSettings = {
  channels: {
    push: { available: true, reason: null },
    telegram: { available: true, reason: null },
    email: { available: false, reason: "not_configured" },
  },
  preferences: [
    { kind: "escalation", inApp: true, push: true, telegram: false, email: false },
    { kind: "acceptance", inApp: true, push: true, telegram: false, email: false },
    { kind: "gate_failed", inApp: true, push: true, telegram: false, email: false },
    { kind: "runner_offline", inApp: true, push: true, telegram: false, email: false },
  ],
  quietHours: { enabled: true, start: "22:00", end: "08:00", timezone: "Europe/Berlin" },
  push: {
    publicKey: Buffer.from(new Uint8Array(65).fill(3)).toString("base64url"),
    subscriptions: [],
  },
  telegram: { linked: false, username: null },
  digestHour: "08:00",
}

const appRoutes = (role: "owner" | "editor" | "viewer" = "owner") => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(contextFor(role)),
  "GET /api/today": () => jsonResponse(today),
  "GET /api/intents": () => jsonResponse({ items: [intentSummary], nextCursor: null }),
  "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () => jsonResponse({ items: [member(role)], nextCursor: null }),
  "GET /api/projects/alpha/intents": () =>
    jsonResponse({ items: [intentDetail.intent], nextCursor: null }),
  "GET /api/projects/alpha/runners": () =>
    jsonResponse({ items: [], nextCursor: null }),
  "GET /api/runners": () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/spec`]: () => jsonResponse(specBundle),
  [`GET /api/intents/${intentId}/findings`]: () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}/plan`]: () => jsonResponse(planFixture),
  [`GET /api/intents/${intentId}/jobs`]: () => jsonResponse({ items: [], nextCursor: null }),
  [`GET /api/intents/${intentId}/evidence`]: () => jsonResponse(buildEvidence),
  [`GET /api/intents/${intentId}/overview`]: () => jsonResponse(intentOverview),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/spec/versions`]: () => jsonResponse(specVersionList),
  "GET /api/channels": () => jsonResponse(channelSettings),
  [`GET /api/intents/${intentId}/memory`]: () =>
    jsonResponse({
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
    }),
})

const AUTH_REQUIRED = () =>
  jsonResponse({ code: "AUTH_REQUIRED", message: "Authentication required" }, 401)

const expectNoShell = () => {
  expect(screen.queryByRole("navigation", { name: "Основная навигация" })).toBeNull()
}

type BootStorage = ReadCacheStorage & { seed: (value: unknown) => void; peek: () => unknown }

const createBootStorage = (): BootStorage => {
  let value: unknown
  return {
    load: async () => value,
    save: async (next) => {
      value = next
    },
    remove: async () => {
      value = undefined
    },
    seed: (next) => {
      value = next
    },
    peek: () => value,
  }
}

const queryEntry = (queryKey: unknown[], data: unknown) => ({
  dehydratedAt: Date.now(),
  queryKey,
  queryHash: JSON.stringify(queryKey),
  state: {
    data,
    dataUpdatedAt: Date.now(),
    dataUpdateCount: 1,
    error: null,
    errorUpdatedAt: 0,
    errorUpdateCount: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    isInvalidated: false,
    status: "success",
    fetchStatus: "idle",
  },
})

const bootEnvelope = (ownerId: string, queries: unknown[]) => ({
  buster: READ_CACHE_BUSTER,
  ownerId,
  createdAt: Date.now(),
  timestamp: Date.now(),
  clientState: { mutations: [], queries },
})

const renderBoot = async (storage: BootStorage, resolveOwner: () => Promise<string>) => {
  const queryClient = createTestQueryClient()
  const cache = createReadCache({ storage })
  const restored = await cache.restore(queryClient, { resolveOwner })
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ["/overview"] }),
  )
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MotionProvider>
          <RouterProvider router={router} />
        </MotionProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return { restored, router, queryClient }
}

describe("public entry", () => {
  it("renders the public surfaces without a session", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({ "GET /api/auth/me": AUTH_REQUIRED })

    const landing = renderApp("/")
    expect(
      await screen.findByRole("heading", {
        name: "Расскажите Intentra, чего вы хотите достичь.",
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Перейти к содержимому" })).toBeInTheDocument()
    expectNoShell()
    landing.unmount()

    const register = renderApp("/register")
    expect(
      await screen.findByRole("heading", { name: "Регистрация", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByRole("note")).toHaveTextContent("Регистрация пока закрыта")
    expect(screen.getByRole("link", { name: "Войти через Pocket ID" })).toHaveAttribute(
      "href",
      "/api/auth/login?redirect=%2Foverview",
    )
    expectNoShell()
    register.unmount()

    const login = renderApp("/login")
    expect(await screen.findByRole("heading", { name: "Вход в Intentra" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Перейти к содержимому" })).toBeInTheDocument()
    expectNoShell()
    login.unmount()

    const authError = renderApp("/auth/error?error=AUTH_REQUIRED")
    expect(
      await screen.findByRole("heading", { name: "Не удалось завершить вход" }),
    ).toBeInTheDocument()
    expectNoShell()
    authError.unmount()

    expect(fetchMock).toHaveBeenCalled()
    expect(fetchMock.mock.calls.some(([input]) => String(input.url).endsWith("/api/auth/me"))).toBe(
      true,
    )
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input.url).includes("/api/search")),
    ).toHaveLength(0)
  })

  it("issues only the session probe from the landing", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({ "GET /api/auth/me": AUTH_REQUIRED })
    const view = renderApp("/")

    expect(
      await screen.findByRole("heading", { name: "Расскажите Intentra, чего вы хотите достичь." }),
    ).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const paths = fetchMock.mock.calls.map(
      ([input]) => new URL(String(input.url), "http://localhost").pathname,
    )
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.every((path) => path === "/api/auth/me")).toBe(true)
    expect(paths).not.toContain("/api/search")
    view.unmount()
  })

  it("renders /register without a session and redirects a signed-in visitor", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": AUTH_REQUIRED })
    const anonymous = renderApp("/register")
    expect(
      await screen.findByRole("heading", { name: "Регистрация", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByRole("note")).toHaveTextContent("Регистрация пока закрыта")
    anonymous.unmount()

    installApiMock(appRoutes())
    const signedIn = renderApp("/register")
    await waitFor(() => expect(signedIn.router.state.location.pathname).toBe("/overview"))
    expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
    signedIn.unmount()
  })

  it("renders the not-found surface outside the auth guard", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": AUTH_REQUIRED })
    const view = renderApp("/does-not-exist")

    expect(
      await screen.findByRole("heading", { name: "Страница не найдена" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Такой страницы нет или вы перешли по устаревшей ссылке."),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "К проектам" })).toHaveAttribute("href", "/projects")
    expectNoShell()
    expect(view.router.state.location.pathname).toBe("/does-not-exist")
  })
})

describe("auth guard", () => {
  it("redirects a 401 to /login with the original path as returnTo", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": AUTH_REQUIRED })
    const view = renderApp("/intents/abc?project=alpha")

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/login")
    })
    expect((view.router.state.location.search as { returnTo?: string }).returnTo).toBe(
      "/intents/abc?project=alpha",
    )
    expect(await screen.findByRole("heading", { name: "Вход в Intentra" })).toBeInTheDocument()
    expectNoShell()
  })

  it("shows an error screen instead of redirecting on a non-401 session failure", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () =>
        jsonResponse({ code: "INTERNAL", message: "boom" }, 500),
    })
    const view = renderApp("/overview")

    expect(
      await screen.findByText("Не удалось загрузить приложение."),
    ).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось загрузить приложение.")
    expect(view.router.state.location.pathname).toBe("/overview")
    expectNoShell()
  })

  it("does not render authenticated content before the session resolves", async () => {
    await i18n.changeLanguage("ru")
    let resolveMe: (response: Response) => void = () => undefined
    installApiMock({
      "GET /api/auth/me": () =>
        new Promise<Response>((resolve) => {
          resolveMe = resolve
        }),
    })
    const view = renderApp("/overview")

    expect(await screen.findByRole("status")).toHaveTextContent("Загрузка…")
    expect(screen.queryByRole("heading", { name: "Обзор" })).toBeNull()
    expectNoShell()
    expect(view.router.options.defaultPendingMs).toBe(0)
    expect(view.router.options.scrollRestoration).toBe(true)

    resolveMe(jsonResponse(user))
    expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
    expect(screen.getAllByRole("navigation", { name: "Основная навигация" }).length).toBeGreaterThan(0)
    expect(document.title).toBe("Обзор — Intentra")
  })
})

const authenticatedRoutes: ReadonlyArray<{ path: string; heading: string; title?: string }> = [
  { path: "/overview", heading: "Обзор" },
  { path: "/work", heading: "Обзор" },
  { path: "/intents", heading: "Интенты" },
  { path: `/intents/${intentId}`, heading: "Хранить интенты" },
  { path: `/intents/${intentId}/context`, heading: "Хранить интенты" },
  { path: `/intents/${intentId}/execution`, heading: "Хранить интенты" },
  { path: `/intents/${intentId}/acceptance`, heading: "Хранить интенты" },
  { path: `/intents/${intentId}/tasks/web-ui`, heading: "Web UI" },
  { path: `/intents/${intentId}/office`, heading: "Front Office" },
  { path: "/projects", heading: "Проекты" },
  { path: "/projects/alpha", heading: "Alpha" },
  { path: "/projects/alpha/members", heading: "Участники" },
  { path: "/projects/alpha/settings", heading: "Настройки проекта" },
  { path: "/projects/alpha/runners", heading: "Runner’ы" },
  { path: "/runners", heading: "Runner’ы" },
  { path: "/memory", heading: "Память" },
  { path: "/settings", heading: "Настройки" },
  { path: "/notifications", heading: "Уведомления" },
  {
    path: "/settings/notifications",
    heading: "Настройки уведомлений",
    title: "Настройки уведомлений — Intentra",
  },
  { path: "/agents", heading: "Команда агентов" },
]

describe("authenticated routes", () => {
  it("redirects the legacy today route to overview and keeps the project", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(appRoutes())
    const view = renderApp("/today?project=alpha")

    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/overview")
    })
    expect(view.router.state.location.search).toEqual({ project: "alpha" })
    expect(await screen.findByRole("heading", { name: "Обзор", level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Сегодня" })).toBeNull()
  })

  it("renders /work as the interim Work home and keeps the project search", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(appRoutes())
    const view = renderApp("/work?project=alpha")

    expect(view.router.state.location.pathname).toBe("/work")
    expect(view.router.state.location.search).toEqual({ project: "alpha" })
    expect(view.router.history.length).toBe(1)
    expect(await screen.findByRole("heading", { name: "Обзор", level: 1 })).toBeInTheDocument()
    view.unmount()
  })

  it("renders every authenticated route inside the shell", async () => {
    await i18n.changeLanguage("ru")

    for (const { path, heading, title } of authenticatedRoutes) {
      installApiMock(appRoutes())
      const view = renderApp(path)
      expect(
        await screen.findByRole("heading", { name: heading }),
        `${path} must render the ${heading} heading`,
      ).toBeInTheDocument()
      if (title !== undefined) {
        expect(document.title, `${path} must set its document title`).toBe(title)
      }
      expect(
        screen.getAllByRole("navigation", { name: "Основная навигация" }).length,
        `${path} must render the shell navigation`,
      ).toBeGreaterThanOrEqual(3)
      expect(document.getElementById("main-content")?.tagName).toBe("MAIN")
      for (const label of ["Работа", "Проекты", "Runner’ы", "Память", "Настройки"]) {
        expect(screen.getAllByText(label).length, `${path} must show ${label}`).toBeGreaterThan(0)
      }
      view.unmount()
    }
  }, 20000)

  it("redirects old project intent and memory URLs with the project preserved", async () => {
    await i18n.changeLanguage("ru")

    installApiMock(appRoutes())
    const intentsView = renderApp("/projects/alpha/intents")
    await waitFor(() => {
      expect(intentsView.router.state.location.pathname).toBe("/intents")
    })
    expect((intentsView.router.state.location.search as { project?: string }).project).toBe("alpha")
    expect(await screen.findByRole("heading", { name: "Интенты", level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Alpha" })).toBeNull()
    intentsView.unmount()

    installApiMock({
      ...appRoutes(),
      "GET /api/projects": () => jsonResponse({ items: [], nextCursor: null }),
    })
    const memoryView = renderApp("/projects/alpha/memory")
    await waitFor(() => {
      expect(memoryView.router.state.location.pathname).toBe("/memory")
    })
    expect((memoryView.router.state.location.search as { project?: string }).project).toBe("alpha")
    expect(await screen.findByRole("heading", { name: "Alpha", level: 1 })).toBeInTheDocument()
    expect(
      within(screen.getByRole("navigation", { name: "Навигационная цепочка" })).getByText("Alpha"),
    ).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Память" })).toBeNull()
  })

  it("validates and canonicalizes the intents search", async () => {
    await i18n.changeLanguage("ru")

    installApiMock(appRoutes())
    const canonical = renderApp("/intents?q=%20abc%20&status=done,active&stage=build")
    await waitFor(() => {
      expect(canonical.router.state.location.search).toEqual({
        q: "abc",
        status: "active,done",
        stage: "build",
      })
    })
    canonical.unmount()

    installApiMock(appRoutes())
    const legacy = renderApp("/intents?status=building")
    await waitFor(() => {
      expect(legacy.router.state.location.search).toEqual({})
    })
    legacy.unmount()

    installApiMock(appRoutes())
    const mine = renderApp("/intents?author=me")
    await waitFor(() => {
      expect(mine.router.state.location.search).toEqual({})
    })
    mine.unmount()

    installApiMock(appRoutes())
    const all = renderApp("/intents?author=all")
    await waitFor(() => {
      expect(all.router.state.location.search).toEqual({ author: "all" })
    })
    all.unmount()
  })

  it("keeps every intent deep link on its own tab and selects exactly one tab", async () => {
    await i18n.changeLanguage("ru")

    const tabs: ReadonlyArray<string> = [
      `/intents/${intentId}`,
      `/intents/${intentId}/context`,
      `/intents/${intentId}/execution`,
      `/intents/${intentId}/acceptance`,
    ]

    for (const path of tabs) {
      installApiMock(appRoutes())
      const view = renderApp(path)
      expect(
        await screen.findByRole("heading", { name: "Хранить интенты", level: 1 }),
        path,
      ).toBeInTheDocument()
      await waitFor(() => {
        expect(document.querySelector('[role="tabpanel"]'), path).not.toBeNull()
      })
      expect(view.router.state.location.pathname).toBe(path)
      const selected = document.querySelectorAll('[role="tab"][aria-selected="true"]')
      expect(selected, path).toHaveLength(1)
      const panel = document.querySelector('[role="tabpanel"]')
      expect(panel?.getAttribute("aria-labelledby"), path).toBe(selected[0]?.id)
      expect(screen.queryByRole("heading", { name: "Вход в Intentra" })).toBeNull()
      view.unmount()
    }
  })

  it("redirects the legacy intent tabs to the four workspace tabs", async () => {
    await i18n.changeLanguage("ru")

    const mappings = [
      ["spec", "execution"],
      ["critic", "execution"],
      ["plan", "execution"],
      ["build", "execution"],
      ["memory", "context"],
      ["evidence", "acceptance"],
    ] as const

    for (const [legacy, canonical] of mappings) {
      installApiMock(appRoutes())
      const view = renderApp(`/intents/${intentId}/${legacy}`)
      await waitFor(() => {
        expect(view.router.state.location.pathname, legacy).toBe(
          `/intents/${intentId}/${canonical}`,
        )
      })
      expect(view.router.history.length, legacy).toBe(1)
      view.unmount()
    }
  })

  it("sets the route title and focuses the surface h1", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(appRoutes())
    const view = renderApp("/projects")

    expect(await screen.findByRole("heading", { name: "Проекты" })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.title).toBe("Проекты — Intentra")
    })

    await view.router.navigate({ to: "/runners" })
    expect(await screen.findByRole("heading", { name: "Runner’ы" })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.title).toBe("Runner’ы — Intentra")
      const active = document.activeElement
      expect(active?.tagName).toBe("H1")
      expect(active?.textContent).toBe("Runner’ы")
      expect(active?.getAttribute("tabindex")).toBe("-1")
    })
    expect(view.router.options.scrollRestoration).toBe(true)
  })

  it("titles the intent workspace with the intent name", async () => {
    await i18n.changeLanguage("ru")
    let resolveIntent: (response: Response) => void = () => undefined
    installApiMock({
      ...appRoutes(),
      [`GET /api/intents/${intentId}`]: () =>
        new Promise<Response>((resolve) => {
          resolveIntent = resolve
        }),
    })
    renderApp(`/intents/${intentId}/execution`)

    await waitFor(() => {
      expect(document.title).toBe("Исполнение — Intentra")
    })
    resolveIntent(jsonResponse(intentDetail))
    await waitFor(() => {
      expect(document.title).toBe("Хранить интенты — Исполнение — Intentra")
    })
  })

  it("registers the push worker once in the authenticated shell", async () => {
    await i18n.changeLanguage("ru")
    const register = vi.fn(async () => ({ scope: "/" }))
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register },
    })
    try {
      window.history.replaceState(null, "", "/overview")
      installApiMock(appRoutes())
      const withoutFlag = renderApp("/overview")
      expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
      await waitFor(() => {
        expect(register).not.toHaveBeenCalled()
      })
      withoutFlag.unmount()

      window.history.replaceState(null, "", "/overview?sw=1")
      installApiMock(appRoutes())
      const withFlag = renderApp("/overview?sw=1")
      expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
      await waitFor(() => {
        expect(register).toHaveBeenCalledTimes(1)
      })
      expect(register).toHaveBeenCalledWith("/sw.js")
      withFlag.unmount()

      window.history.replaceState(null, "", "/overview?sw=1")
      installApiMock(appRoutes())
      const again = renderApp("/overview?sw=1")
      expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
      await waitFor(() => {
        expect(register).toHaveBeenCalledTimes(1)
      })
      again.unmount()
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker")
      window.history.replaceState(null, "", "/")
    }
  })
})

describe("persisted boot", () => {
  it("boots the authenticated shell from the persisted cache when the offline boot request fails", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => {
        throw new Error("offline")
      },
      "GET /api/me/context": () => {
        throw new Error("offline")
      },
      "GET /api/today": () => {
        throw new Error("offline")
      },
      "GET /api/notifications/unread-count": () => {
        throw new Error("offline")
      },
    })
    const storage = createBootStorage()
    storage.seed(
      bootEnvelope(user.id, [
        queryEntry(["me"], user),
        queryEntry(["today", null], today),
      ]),
    )

    const { restored } = await renderBoot(storage, async () => {
      throw new Error("offline")
    })
    expect(restored).toBe(true)

    expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
    expect(
      await screen.findByText("Нет связи. Показаны последние загруженные данные."),
    ).toBeInTheDocument()
    expect(screen.queryByText("Не удалось загрузить приложение.")).toBeNull()
  })

  it("clears the persisted store when the boot request is unauthorized", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": AUTH_REQUIRED })
    const storage = createBootStorage()
    storage.seed(bootEnvelope(user.id, [queryEntry(["me"], user)]))

    const { router } = await renderBoot(storage, async () => {
      throw new ApiRequestError("expired", "AUTH_REQUIRED", 401)
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login")
    })
    expect(storage.peek()).toBeUndefined()
    expect(await screen.findByRole("heading", { name: "Вход в Intentra" })).toBeInTheDocument()
  })

  it("does not render the persisted reads of the previous account at boot", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/today": () =>
        jsonResponse({
          ...today,
          requiresYou: { escalations: [], awaitingAcceptance: [] },
        }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    })
    const storage = createBootStorage()
    storage.seed(bootEnvelope("user-a", [queryEntry(["today", null], today)]))

    const { restored } = await renderBoot(storage, async () => user.id)
    expect(restored).toBe(false)
    expect(storage.peek()).toBeUndefined()

    expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument()
    expect(screen.queryByText("Какую базу использовать?")).toBeNull()
  })
})

describe("removed office search parameter", () => {
  it("ignores the removed office search parameter", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(appRoutes())
    const view = renderApp(`/intents/${intentId}?office=1`)

    expect(
      await screen.findByRole("heading", { name: "Хранить интенты", level: 1 }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/intents/${intentId}`)
    })
    expect(screen.getByRole("tab", { name: "Обзор" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(document.getElementById("front-office-trigger")).toHaveAttribute(
      "href",
      `/intents/${intentId}/office`,
    )
    expect(screen.queryByText("Фронт-офис")).toBeNull()
  })
})
