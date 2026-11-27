import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { WeekPulse } from "./WeekPulse"
import type { WeekPulseDay } from "./WeekPulse"

const days: WeekPulseDay[] = [
  { label: "Пн", value: 4, max: 7, valueText: "4 из 7" },
  { label: "Вт", value: 2, max: 7, valueText: "2 из 7" },
  { label: "Ср", value: 5, max: 7, valueText: "5 из 7" },
  { label: "Чт", value: 3, max: 7, valueText: "3 из 7" },
  { label: "Пт", value: 6, max: 7, valueText: "6 из 7" },
  { label: "Сб", value: 1, max: 7, valueText: "1 из 7" },
  { label: "Вс", value: 2, max: 7, valueText: "2 из 7" },
]

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")

describe("WeekPulse", () => {
  it("exposes the weekly total, the data table and the table toggle", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <WeekPulse
        days={days}
        totalLabel="За неделю: 23 из 49"
        toggleLabel="Показать таблицей"
        tableCaption="Активность за неделю"
      />,
    )

    const chart = screen.getByRole("img", { name: "За неделю: 23 из 49" })
    expect(chart).toHaveClass("p-weekpulse__bars")
    expect(chart.querySelectorAll(".p-weekpulse__bar")).toHaveLength(7)
    expect(screen.getByText("Пн: 4 из 7")).toBeInTheDocument()
    expect(screen.getByText("Вс: 2 из 7")).toBeInTheDocument()

    const table = screen.getByRole("table")
    expect(table).toHaveClass("p-visually-hidden")
    expect(table.querySelector("caption")).toHaveTextContent("Активность за неделю")
    expect(table.querySelectorAll("tbody tr")).toHaveLength(7)

    const toggle = screen.getByRole("button", { name: "Показать таблицей" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    expect(toggle).toHaveAttribute("aria-controls", table.id)

    await user.click(toggle)
    expect(toggle).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("table")).not.toHaveClass("p-visually-hidden")
    expect(container.querySelectorAll(".p-visually-hidden")).toHaveLength(7)

    expect(primitivesCss).toContain("prefers-reduced-motion")
    expect(primitivesCss).toMatch(/animation:\s*none/)
  })
})
