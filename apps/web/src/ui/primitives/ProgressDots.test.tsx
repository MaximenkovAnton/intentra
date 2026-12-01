import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { ProgressDots } from "./ProgressDots"

const STATES = [
  "done",
  "done",
  "done",
  "live",
  "queued",
  "queued",
  "queued",
  "queued",
  "queued",
  "regressed",
] as const

const LEGEND =
  "1 — уточнение · 2 — спецификация · 3 — план · 4–7 — задачи · 8 — проверка с DoD · 9 — тесты · 10 — готово"
const REGRESS = "Регресс: янтарная точка — задача вернулась к работе после готовности."

describe("ProgressDots", () => {
  it("renders ten dots with the given states", () => {
    render(<ProgressDots states={STATES} label="Прогресс 4 из 10" legend={LEGEND} />)

    const img = screen.getByRole("img", { name: "Прогресс 4 из 10" })
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute("title", LEGEND)
    const dots = document.querySelectorAll("[data-dot]")
    expect(dots).toHaveLength(10)
    expect(Array.from(dots).map((dot) => dot.getAttribute("data-dot"))).toEqual([...STATES])
    expect(document.querySelectorAll(".p-dot--done")).toHaveLength(3)
    expect(document.querySelectorAll(".p-dot--live")).toHaveLength(1)
    expect(document.querySelectorAll(".p-dot--queued")).toHaveLength(5)
    expect(document.querySelectorAll(".p-dot--regressed")).toHaveLength(1)
  })

  it("opens the dots legend", async () => {
    const user = userEvent.setup()
    render(
      <ProgressDots
        states={STATES}
        label="Прогресс 4 из 10"
        legend={LEGEND}
        legendRegress={REGRESS}
        legendTrigger="Легенда точек"
        closeLabel="Закрыть"
      />,
    )

    await user.click(screen.getByRole("button", { name: "Легенда точек" }))
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveTextContent(LEGEND)
    expect(dialog).toHaveTextContent(REGRESS)

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
