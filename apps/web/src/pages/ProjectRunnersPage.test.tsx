import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { RunnerSummary } from "../api/types"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  meContext,
  member,
  project,
  queueView,
  runnerDetail,
  runnerId,
  runnerList,
  runnerSummary,
  runnerSummaryList,
  user,
} from "../test/fixtures"
import { installShellApi } from "../test/miniRouter"
import { renderApp } from "../test/render"

configure({ asyncUtilTimeout: 5_000 })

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
  "GET /api/workspaces/platform/queue": () => jsonResponse(queueView),
  [`GET /api/runners/${runnerId}`]: () => jsonResponse(runnerDetail),
})

const countPath = (fetchMock: FetchMock, path: string): number =>
  requestPaths(fetchMock).filter((requestPath) => requestPath === path).length

describe("ProjectRunnersPage", () => {
  afterEach(() => {
    vi.stubGlobal("EventSource", undefined)
    vi.useRealTimers()
    FakeEventSource.instances = []
  })

  it("reads the project runner summaries and shows the runner slots", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const fetchMock = installApiMock({
      ...projectRunnerRoutes(),
      "GET /api/workspaces/platform/queue": () =>
        jsonResponse({
          ...queueView,
          totals: { queued: 1, active: 3, capacity: 5, free: 2, reserved: 1 },
          runners: [
            {
              runnerId,
              name: "build-box",
              online: true,
              capacity: 5,
              reserved: 1,
              free: 2,
              batchPausedAt: null,
            },
          ],
        }),
    })
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    const card = screen.getByText("build-box").closest(".p-card")
    if (card === null) throw new Error("the runner card is absent")
    expect(await within(card as HTMLElement).findByText("В работе")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("3")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("Свободно")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("2")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("Резерв под ответы")).toBeInTheDocument()
    expect(within(card as HTMLElement).getByText("1")).toBeInTheDocument()
    expect(
      await screen.findByRole("button", { name: "Создать токен регистрации" }),
    ).toBeInTheDocument()
    expect(countPath(fetchMock, "/api/projects/alpha/runners")).toBe(1)
    expect(countPath(fetchMock, "/api/runners")).toBe(0)
    expect(countPath(fetchMock, "/api/workspaces/platform/queue")).toBe(1)
  })

  it("asks before revoking a project runner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    let deleteCalls = 0
    installApiMock({
      ...projectRunnerRoutes(),
      [`DELETE /api/runners/${runnerId}`]: () => {
        deleteCalls += 1
        return new Response(null, { status: 204 })
      },
    })
    const user = userEvent.setup()
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать раннер?" })
    expect(deleteCalls).toBe(0)
    expect(
      within(confirm).getByText("«build-box» потеряет доступ к центру и перестанет получать задачи."),
    ).toBeInTheDocument()

    await user.click(within(confirm).getByRole("button", { name: "Отозвать раннер" }))
    await waitFor(() => {
      expect(deleteCalls).toBe(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Отозвать раннер?" })).toBeNull()
    })
  })

  it("refetches the project tab on a runner event", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    vi.stubGlobal("EventSource", FakeEventSource)
    const fetchMock = installApiMock(projectRunnerRoutes())
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("build-box")).toBeInTheDocument()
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

  it("groups the project runners by project and shows each runner owner", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    installApiMock({
      ...projectRunnerRoutes(),
      "GET /api/projects/alpha/runners": () =>
        jsonResponse({
          items: [
            {
              ...runnerSummary,
              id: "own-runner",
              name: "own-runner",
              ownerUserId: user.id,
              ownerName: "Яна",
            },
            {
              ...runnerSummary,
              id: "marina-runner",
              name: "marina-runner",
              ownerUserId: "marina-owner",
              ownerName: "Marina",
            },
          ],
          nextCursor: null,
        }),
    })
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("Marina")).toBeInTheDocument()
    expect(screen.getByText("Яна")).toBeInTheDocument()
    expect(
      [...document.querySelectorAll(".runner-project-group > .p-screen__header h3")].map(
        (element) => element.textContent,
      ),
    ).toEqual(["Alpha"])
  })

  it("keeps revoked project runners out of the groups and in the collapsed section", async () => {
    await i18n.changeLanguage("ru")
    installShellApi()
    const revoked = (id: string, ownerUserId: string, ownerName: string): RunnerSummary => ({
      ...runnerSummary,
      id,
      name: id,
      ownerUserId,
      ownerName,
      status: "online",
      revokedAt: new Date().toISOString(),
    })
    installApiMock({
      ...projectRunnerRoutes(),
      "GET /api/projects/alpha/runners": () =>
        jsonResponse({
          items: [
            {
              ...runnerSummary,
              id: "marina-active",
              name: "marina-active",
              ownerUserId: "marina-owner",
              ownerName: "Marina",
            },
            revoked("old-alpha", user.id, "Яна"),
            revoked("old-alpha-2", user.id, "Яна"),
            revoked("old-marina", "marina-owner", "Marina"),
          ],
          nextCursor: null,
        }),
    })
    renderApp("/projects/alpha/runners")

    expect(await screen.findByText("marina-active")).toBeInTheDocument()
    const details = document.querySelectorAll("details.runner-revoked")
    expect(details).toHaveLength(1)
    const revokedDetails = details[0] as HTMLDetailsElement
    expect(revokedDetails.open).toBe(false)
    expect(revokedDetails.querySelector("summary")?.textContent).toBe("Отозванные")

    const groups = document.querySelectorAll(".runner-project-group")
    const groupText = [...groups].map((element) => element.textContent ?? "").join(" ")
    for (const name of ["old-alpha", "old-alpha-2", "old-marina"]) {
      expect(groupText).not.toContain(name)
    }
    const lastGroup = groups[groups.length - 1] as HTMLElement
    expect(
      lastGroup.compareDocumentPosition(revokedDetails) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(revokedDetails.closest(".runner-project-group")).toBeNull()
    expect(within(revokedDetails).getAllByText("Отозван")).toHaveLength(3)
    const revokedText = revokedDetails.textContent ?? ""
    for (const literal of ["old-alpha", "old-alpha-2", "old-marina", "Детали", "Только просмотр"]) {
      expect(revokedText).toContain(literal)
    }
    expect(revokedText).not.toContain("Онлайн")
    for (const label of ["Отозвать", "Обновление", "Автообновление"]) {
      expect(screen.queryByText(label)).toBeNull()
    }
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
