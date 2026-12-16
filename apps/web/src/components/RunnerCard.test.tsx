import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import type { Runner } from "../api/types"
import { installApiMock } from "../test/apiMock"
import { runner } from "../test/fixtures"
import { createWaitingUpdateManager } from "../test/pwaUpdate"
import { renderWithProviders } from "../test/render"
import { RunnerCard } from "./RunnerCard"

const card = (
  overrides: Partial<Runner> = {},
  canManage = true,
  bindings: {
    projectKeys?: readonly string[]
    staleProjectKeys?: readonly string[]
    projectNames?: Readonly<Record<string, string>>
  } = {},
) => (
  <RunnerCard
    runner={{ ...runner, ...overrides } satisfies Runner}
    slots={null}
    projectKeys={bindings.projectKeys}
    staleProjectKeys={bindings.staleProjectKeys}
    projectNames={bindings.projectNames}
    canManage={canManage}
    now={Date.now()}
    locale="ru"
    onDetails={vi.fn()}
    onRename={vi.fn()}
    onRotate={vi.fn()}
    onRevoke={vi.fn()}
    onPause={vi.fn()}
  />
)

describe("RunnerCard", () => {
  it("defers the update while the rename field has unsaved input", async () => {
    await i18n.changeLanguage("ru")
    const user = userEvent.setup()
    renderWithProviders(card())

    await user.click(screen.getByRole("button", { name: "Переименовать" }))
    await user.type(screen.getByLabelText("Имя"), " renamed")

    const { manager, postMessage } = createWaitingUpdateManager()
    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
  })

  it("shows the reported telemetry and an honest placeholder for missing values", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      <>
        {card(
          {
            name: "reported",
            maxConcurrentJobs: 3,
            cpuLoadPercent: 42,
            memoryUsedBytes: 8589934592,
            memoryTotalBytes: 17179869184,
            adapters: [{ id: "cli", label: "CLI (codex)" }],
          },
          false,
        )}
        {card({ name: "zero-load", cpuLoadPercent: 0 }, false)}
        {card({ name: "null-telemetry" }, false)}
      </>,
    )

    expect(screen.getAllByText("Макс. параллельно")).toHaveLength(3)
    expect(screen.getByText("3")).toBeInTheDocument()
    expect(screen.getAllByText("CPU")).toHaveLength(3)
    expect(screen.getByText("42%")).toBeInTheDocument()
    expect(screen.getByText("0%")).toBeInTheDocument()
    expect(screen.getAllByText("RAM")).toHaveLength(3)
    expect(screen.getByText("8.0 / 16.0 ГБ")).toBeInTheDocument()
    expect(screen.getAllByText("Агенты")).toHaveLength(3)
    expect(screen.getByText("CLI (codex)")).toBeInTheDocument()
    const nullCard = screen.getByText("null-telemetry").closest(".p-card")
    if (nullCard === null) throw new Error("the null-telemetry card is absent")
    expect(within(nullCard as HTMLElement).getAllByText("Пока недоступно")).toHaveLength(4)
  })

  it("shows the working, free and reserved slots", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      <RunnerCard
        runner={runner}
        slots={{ active: 4, free: 1, reserved: 2 }}
        canManage={false}
        now={Date.now()}
        locale="ru"
        onDetails={vi.fn()}
        onRename={vi.fn()}
        onRotate={vi.fn()}
        onRevoke={vi.fn()}
      />,
    )

    expect(screen.getByText("В работе")).toBeInTheDocument()
    expect(screen.getByText("4")).toBeInTheDocument()
    expect(screen.getByText("Свободно")).toBeInTheDocument()
    expect(screen.getByText("1")).toBeInTheDocument()
    expect(screen.getByText("Резерв под ответы")).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.queryByText("Активная задача")).toBeNull()
  })

  it("opens the update policy in the card disclosure for the owner", async () => {
    await i18n.changeLanguage("ru")
    const bodies: string[] = []
    const fetchMock = installApiMock({
      [`PUT /api/runners/${runner.id}/update-policy`]: async (request) => {
        bodies.push(await request.text())
        return new Response(null, { status: 204 })
      },
    })
    const user = userEvent.setup()
    renderWithProviders(card())

    await user.click(screen.getByText("Обновление"))
    expect(screen.getByLabelText("Пин версии")).toBeInTheDocument()
    expect(screen.getByRole("switch", { name: "Автообновление" })).toBeInTheDocument()
    await user.type(screen.getByLabelText("Пин версии"), "0.2.0")
    await user.click(screen.getByRole("button", { name: "Закрепить" }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
    expect(bodies).toEqual([JSON.stringify({ pinnedVersion: "0.2.0", autoUpdate: true })])
  })

  it("offers no job transfer or separate disable action", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(card())
    expect(screen.queryByRole("button", { name: /передать/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /отключить/i })).toBeNull()
    expect(screen.getByRole("button", { name: "Отозвать" })).toBeInTheDocument()
  })

  it("renders the active project names and marks the stale bindings", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      card({}, false, {
        projectKeys: ["alpha", "beta"],
        staleProjectKeys: ["gamma"],
        projectNames: { alpha: "Alpha", beta: "Beta", gamma: "Gamma" },
      }),
    )

    expect(screen.getByText("Проекты")).toBeInTheDocument()
    expect(screen.getByText("Alpha, Beta")).toBeInTheDocument()
    expect(screen.getByText("Устаревшие привязки")).toBeInTheDocument()
    expect(screen.getByText("Gamma")).toBeInTheDocument()
    expect(screen.getByText("устарел")).toBeInTheDocument()
    expect(screen.queryByText("gamma")).toBeNull()
  })

  it("toggles the batch pause for the owner", async () => {
    await i18n.changeLanguage("ru")
    const onPause = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <RunnerCard
        runner={runner}
        slots={null}
        canManage
        now={Date.now()}
        locale="ru"
        onDetails={vi.fn()}
        onRename={vi.fn()}
        onRotate={vi.fn()}
        onRevoke={vi.fn()}
        onPause={onPause}
      />,
    )

    await user.click(screen.getByRole("button", { name: "Пауза сборок" }))
    expect(onPause).toHaveBeenCalledTimes(1)
  })

  it("offers the resume action when the runner is batch-paused", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(card({ batchPausedAt: "2026-01-01T00:00:00.000Z" }))
    expect(screen.getByRole("button", { name: "Возобновить сборки" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Пауза сборок" })).toBeNull()
  })
})
