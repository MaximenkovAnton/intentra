import { act, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  meContext,
  member,
  project,
  runnerDetail,
  runnerId,
  runnerList,
  runnerSummaryList,
  user,
} from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"

type Listener = (event: MessageEvent<string>) => void

class FakeEventSource {
  static instances: FakeEventSource[] = []
  readonly url: string
  closed = false
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  private readonly listeners = new Map<string, Listener[]>()

  constructor(url: string) {
    this.url = url
    FakeEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const current = this.listeners.get(type) ?? []
    current.push(listener)
    this.listeners.set(type, current)
  }

  close(): void {
    this.closed = true
  }

  emit(type: string, data: unknown, lastEventId = ""): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data: JSON.stringify(data), lastEventId } as MessageEvent<string>)
    }
  }
}

type FetchMock = ReturnType<typeof installApiMock>

const requestPaths = (fetchMock: FetchMock): string[] =>
  fetchMock.mock.calls.map(([input]) => new URL(input.url, "http://localhost").pathname)

const projectRunnerRoutes = () => ({
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () => jsonResponse({ items: [member("owner")], nextCursor: null }),
  "GET /api/projects/alpha/runners": () => jsonResponse(runnerSummaryList),
  "GET /api/runners": () => jsonResponse(runnerList),
  [`GET /api/runners/${runnerId}`]: () => jsonResponse(runnerDetail),
})

const countPath = (fetchMock: FetchMock, path: string): number =>
  requestPaths(fetchMock).filter((requestPath) => requestPath === path).length

describe("ProjectRunnersPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    FakeEventSource.instances = []
  })

  it("reads the project runner summaries and shows the active job", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock(projectRunnerRoutes())
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("Хранить интенты")).toBeInTheDocument()
    expect(screen.getByText("build-box")).toBeInTheDocument()
    expect(
      await screen.findByRole("button", { name: "Создать токен регистрации" }),
    ).toBeInTheDocument()
    expect(countPath(fetchMock, "/api/projects/alpha/runners")).toBe(1)
    expect(countPath(fetchMock, "/api/runners")).toBe(0)
  })

  it("refetches the project tab on a runner event", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    vi.stubGlobal("EventSource", FakeEventSource)
    const fetchMock = installApiMock(projectRunnerRoutes())
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("Хранить интенты")).toBeInTheDocument()
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected a shell stream")
    expect(source.url).toBe("/api/events")
    expect(source.url.includes("project=")).toBe(false)

    await act(async () => {
      source.emit("runner.updated", {
        id: "evt-1",
        type: "runner.updated",
        projectId: project.id,
        at: "2026-01-01T00:00:00.000Z",
      })
    })

    await waitFor(() => {
      expect(countPath(fetchMock, "/api/projects/alpha/runners")).toBe(2)
    })
  })

  it("keeps the relative heartbeat advancing", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock(projectRunnerRoutes())
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("Активность 2 мин назад")).toBeInTheDocument()
    vi.useFakeTimers()
    await act(async () => {
      window.dispatchEvent(new Event("offline"))
    })
    await act(async () => {
      window.dispatchEvent(new Event("online"))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(screen.getByText("Активность 3 мин назад")).toBeInTheDocument()
  })
})
