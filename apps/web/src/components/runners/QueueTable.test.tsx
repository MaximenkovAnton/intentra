import type { QueueView } from "@intentra/contracts"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { isoNow, jobId, queueView } from "../../test/fixtures"
import { renderWithProviders } from "../../test/render"
import { QueueTable } from "./QueueTable"

const runnerQueueItem = (
  overrides: Record<string, unknown>,
): QueueView["projects"][number]["items"][number] =>
  ({
    jobId,
    intentId: "00000000-0000-4000-8000-000000000102",
    intentTitle: "Хранить интенты",
    intentPriority: "normal",
    kind: "build",
    lane: "batch",
    position: 1,
    reason: "waiting_slot",
    wait: null,
    queuedAt: isoNow,
    ...overrides,
  }) as QueueView["projects"][number]["items"][number]

const viewWith = (projects: QueueView["projects"]): QueueView => ({
  ...queueView,
  totals: { queued: 3, active: 1, capacity: 4, free: 2, reserved: 1 },
  projects,
})

const twoProjects = (): QueueView =>
  viewWith([
    {
      projectKey: "alpha",
      projectName: "Alpha",
      queued: 1,
      active: 1,
      items: [
        runnerQueueItem({
          lane: "batch",
          reason: "reserved_for_interactive",
          wait: { minMs: 60_000, maxMs: 120_000 },
        }),
      ],
    },
    {
      projectKey: "beta",
      projectName: "Beta",
      queued: 1,
      active: 0,
      items: [runnerQueueItem({ lane: "interactive", reason: "runner_offline", wait: null })],
    },
  ])

const noRunnerView = (): QueueView =>
  viewWith([
    {
      projectKey: "web",
      projectName: "Web",
      queued: 1,
      active: 0,
      items: [runnerQueueItem({ reason: "no_runner" })],
    },
  ])

describe("QueueTable", () => {
  it("groups the queue by project with position, reason, wait and lane", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      <QueueTable
        view={twoProjects()}
        canConnect
        onConnectProject={() => {
          return undefined
        }}
      />,
    )

    expect(screen.getByRole("heading", { name: "Очередь по проектам" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Alpha" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Beta" })).toBeInTheDocument()
    expect(screen.getByText("alpha")).toBeInTheDocument()
    expect(screen.getByText("beta")).toBeInTheDocument()

    const alphaTable = screen.getByRole("table", { name: "Очередь проекта Alpha" })
    expect(within(alphaTable).getByText("1")).toBeInTheDocument()
    expect(within(alphaTable).getByText("Ждёт интерактивный слот")).toBeInTheDocument()
    expect(within(alphaTable).getByText("1 мин – 2 мин")).toBeInTheDocument()
    expect(within(alphaTable).getByText("пакетная")).toBeInTheDocument()

    const betaTable = screen.getByRole("table", { name: "Очередь проекта Beta" })
    expect(within(betaTable).getByText("Раннер офлайн")).toBeInTheDocument()
    expect(within(betaTable).getByText("неизвестно")).toBeInTheDocument()
    expect(within(betaTable).getByText("интерактивная")).toBeInTheDocument()
  })

  it("offers the connect action for a project whose queue has no runner", async () => {
    await i18n.changeLanguage("ru")
    const onConnectProject = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <QueueTable view={noRunnerView()} canConnect onConnectProject={onConnectProject} />,
    )

    expect(screen.getByText("Нужен раннер проекта web")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Web" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Подключить раннер" }))
    expect(onConnectProject).toHaveBeenCalledTimes(1)
  })

  it("keeps the message but hides the connect action outside the workspace owner", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      <QueueTable
        view={noRunnerView()}
        canConnect={false}
        onConnectProject={() => {
          return undefined
        }}
      />,
    )

    expect(screen.getByText("Нужен раннер проекта web")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Подключить раннер" })).toBeNull()
  })

  it("scopes the table to the project from the search params", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      <QueueTable
        view={twoProjects()}
        project="alpha"
        canConnect
        onConnectProject={() => {
          return undefined
        }}
      />,
    )

    expect(screen.getByRole("heading", { name: "Alpha" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Beta" })).toBeNull()
    expect(screen.queryByText("beta")).toBeNull()
  })
})
