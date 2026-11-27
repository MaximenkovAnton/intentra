import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { announce, LiveRegions } from "./LiveRegions"

describe("LiveRegions", () => {
  it("mounts three polite regions and updates the addressed one", () => {
    render(<LiveRegions />)

    const regions = document.querySelectorAll('[aria-live="polite"]')
    expect(regions).toHaveLength(3)

    const progress = document.getElementById("live-progress")
    const escalations = document.getElementById("live-escalations")
    const connectivity = document.getElementById("live-connectivity")
    expect(progress).toHaveAttribute("aria-live", "polite")
    expect(escalations).toHaveAttribute("aria-live", "polite")
    expect(connectivity).toHaveAttribute("aria-live", "polite")

    announce("progress", "Обновлено")
    expect(progress).toHaveTextContent("Обновлено")
    expect(escalations).toBeEmptyDOMElement()
    expect(connectivity).toBeEmptyDOMElement()

    announce("progress", "Готово")
    expect(progress).toHaveTextContent("Готово")
    expect(escalations).toBeEmptyDOMElement()
    expect(connectivity).toBeEmptyDOMElement()
  })
})
