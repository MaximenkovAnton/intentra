import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { ProgressBar } from "./ProgressBar"
import { Skeleton } from "./Skeleton"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")
const baseCss = readFileSync(resolve(process.cwd(), "src/styles/base.css"), "utf8")

describe("Progress", () => {
  it("exposes determinate and indeterminate progress and hides skeletons", async () => {
    for (const value of [0, 40, 100]) {
      const { unmount } = render(<ProgressBar value={value} label="Прогресс" />)
      const bar = screen.getByRole("progressbar", { name: "Прогресс" })
      expect(bar).toHaveAttribute("aria-valuemin", "0")
      expect(bar).toHaveAttribute("aria-valuemax", "100")
      expect(bar).toHaveAttribute("aria-valuenow", String(value))
      unmount()
    }

    const { unmount: unmountRange } = render(
      <ProgressBar value={4} min={1} max={7} valueText="4 из 7: Исполнение" label="Прогресс" />,
    )
    const ranged = screen.getByRole("progressbar", { name: "Прогресс" })
    expect(ranged).toHaveAttribute("aria-valuemin", "1")
    expect(ranged).toHaveAttribute("aria-valuemax", "7")
    expect(ranged).toHaveAttribute("aria-valuenow", "4")
    expect(ranged).toHaveAttribute("aria-valuetext", "4 из 7: Исполнение")
    unmountRange()

    const { unmount: unmountIndeterminate } = render(
      <ProgressBar indeterminate label="Прогресс" />,
    )
    const indeterminate = screen.getByRole("progressbar", { name: "Прогресс" })
    expect(indeterminate).not.toHaveAttribute("aria-valuenow")
    expect(indeterminate).toHaveClass("p-progress--indeterminate")
    unmountIndeterminate()

    const { container } = render(<Skeleton lines={2} />)
    await waitFor(() => {
      expect(container.querySelectorAll(".p-skeleton")).toHaveLength(2)
    })
    const skeleton = container.querySelector("[aria-busy='true']")
    expect(skeleton).not.toBeNull()
    expect(skeleton).toHaveAttribute("aria-busy", "true")
    const lines = container.querySelectorAll(".p-skeleton")
    for (const line of lines) {
      expect(line).toHaveAttribute("aria-hidden", "true")
    }

    expect(primitivesCss).toContain("prefers-reduced-motion")
    expect(primitivesCss).toMatch(/animation:\s*none/)
    expect(primitivesCss).toMatch(
      /\.p-progress\s*\{[^}]*border:\s*1px solid var\(--color-border-strong\)/,
    )
    expect(primitivesCss).toMatch(
      /\.p-skeleton\s*\{[^}]*border:\s*1px solid var\(--color-border-strong\)/,
    )
    expect(baseCss).toMatch(/\.p-progress,\s*\.p-skeleton\s*\{[^}]*border-color:\s*CanvasText/s)
  })
})
