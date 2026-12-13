import type { QueueView } from "@intentra/contracts"
import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { isoNow, queueView, runnerId } from "../../test/fixtures"
import { renderWithProviders } from "../../test/render"
import { CapacityHero } from "./CapacityHero"

const queueRunner = (batchPausedAt: string | null) => ({
  runnerId,
  name: "build-box",
  online: true,
  capacity: 4,
  reserved: 1,
  free: 2,
  batchPausedAt,
})

const viewWith = (overrides: Partial<QueueView> = {}): QueueView => ({
  ...queueView,
  totals: { queued: 2, active: 1, capacity: 4, free: 2, reserved: 1 },
  runners: [queueRunner(null)],
  ...overrides,
})

const metric = (label: string): HTMLElement => {
  const row = screen.getByText(label).closest("p")
  if (row === null) throw new Error(`the ${label} metric row is absent`)
  return row as HTMLElement
}

describe("CapacityHero", () => {
  it("renders the workspace slots and the reserved share", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(<CapacityHero view={viewWith()} />)

    expect(screen.getByRole("heading", { name: "Ёмкость" })).toBeInTheDocument()
    expect(within(metric("Всего слотов")).getByText("4")).toBeInTheDocument()
    expect(within(metric("В работе")).getByText("1")).toBeInTheDocument()
    expect(within(metric("В очереди")).getByText("2")).toBeInTheDocument()
    expect(within(metric("Свободно")).getByText("2")).toBeInTheDocument()
    expect(within(metric("Резерв под ответы")).getByText("1")).toBeInTheDocument()
    expect(screen.getByText("пакетные · интерактивные · свободно")).toBeInTheDocument()

    const progress = screen.getByRole("progressbar", { name: "Доля резерва под ответы" })
    expect(progress).toHaveAttribute("aria-valuenow", "1")
    expect(progress).toHaveAttribute("aria-valuemax", "4")
    expect(progress).toHaveAttribute("aria-valuetext", "1 из 4")
  })

  it("shows the pause legend only when a runner is batch-paused", async () => {
    await i18n.changeLanguage("ru")
    const view = renderWithProviders(<CapacityHero view={viewWith()} />)
    expect(screen.queryByText("сборки на паузе · ответы идут")).toBeNull()
    view.unmount()

    renderWithProviders(
      <CapacityHero view={viewWith({ runners: [queueRunner(isoNow)] })} />,
    )
    expect(screen.getByText("сборки на паузе · ответы идут")).toBeInTheDocument()
  })

  it("renders the empty state when no runner provides capacity", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(<CapacityHero view={viewWith({ runners: [] })} />)

    expect(screen.getByText("Нет доступной ёмкости.")).toBeInTheDocument()
    expect(screen.getByText("Подключите раннер, чтобы появились слоты.")).toBeInTheDocument()
    expect(screen.queryByRole("progressbar")).toBeNull()
  })
})
