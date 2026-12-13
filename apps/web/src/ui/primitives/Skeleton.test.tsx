import { act, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Skeleton } from "./Skeleton"

describe("Skeleton", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("renders nothing before 120 ms and the lines at the gate", () => {
    vi.useFakeTimers()
    const { container } = render(<Skeleton lines={2} />)

    act(() => {
      vi.advanceTimersByTime(119)
    })
    expect(container.querySelector(".p-skeleton-group")).toBeNull()
    expect(container.querySelectorAll(".p-skeleton")).toHaveLength(0)

    act(() => {
      vi.advanceTimersByTime(1)
    })
    const group = container.querySelector(".p-skeleton-group")
    expect(group).not.toBeNull()
    expect(group).toHaveAttribute("aria-busy", "true")
    expect(container.querySelectorAll(".p-skeleton")).toHaveLength(2)
    for (const line of container.querySelectorAll(".p-skeleton")) {
      expect(line).toHaveAttribute("aria-hidden", "true")
    }
  })

  it("keeps the caller's aria-busy container from the first render", () => {
    vi.useFakeTimers()
    const { container } = render(
      <section aria-busy="true" aria-label="Загрузка">
        <Skeleton lines={1} />
      </section>,
    )

    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true")
    act(() => {
      vi.advanceTimersByTime(119)
    })
    expect(container.querySelector(".p-skeleton")).toBeNull()
    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true")

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(container.querySelectorAll(".p-skeleton")).toHaveLength(1)
  })
})
