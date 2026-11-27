import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { MotionProvider, useMotion } from "./MotionProvider"
import { DEFAULT_MOTION, MOTION_STORAGE_KEY } from "./motion"

const Toggle = () => {
  const { preference, setPreference } = useMotion()
  const next = preference === "on" ? "off" : "on"
  return (
    <button type="button" onClick={() => setPreference(next)}>
      {preference}
    </button>
  )
}

describe("motion preference", () => {
  it("persists the animation preference and applies it to the document", async () => {
    const user = userEvent.setup()
    render(
      <MotionProvider>
        <Toggle />
      </MotionProvider>,
    )

    expect(DEFAULT_MOTION).toBe("on")
    expect(document.documentElement.dataset.motion).toBe("on")
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBeNull()

    await user.click(screen.getByRole("button", { name: "on" }))
    expect(document.documentElement.dataset.motion).toBe("off")
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBe("off")

    render(
      <MotionProvider>
        <Toggle />
      </MotionProvider>,
    )
    expect(screen.getAllByRole("button", { name: "off" }).length).toBeGreaterThan(0)
    expect(document.documentElement.dataset.motion).toBe("off")

    const base = readFileSync(resolve(process.cwd(), "src/styles/base.css"), "utf8")
    expect(base).toContain('[data-motion="off"]')
    expect(base).toContain("animation: none")
    expect(base).toContain("transition: none")
  })
})
