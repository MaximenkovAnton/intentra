import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import { Tabs } from "./Tabs"

const TabsHarness = () => {
  const [value, setValue] = useState("spec")
  return (
    <Tabs
      label="Вкладки интента"
      value={value}
      onChange={setValue}
      items={[
        { value: "overview", label: "Обзор", content: "Обзор интента" },
        { value: "spec", label: "Спека", content: "Спека интента" },
        { value: "plan", label: "План", content: "План интента" },
      ]}
    />
  )
}

describe("moves selection with arrows, Home and End", () => {
  it("moves selection with arrows, Home and End", async () => {
    const user = userEvent.setup()
    render(<TabsHarness />)
    const list = screen.getByRole("tablist", { name: "Вкладки интента" })
    expect(list).toBeInTheDocument()
    const tabs = screen.getAllByRole("tab")
    expect(tabs).toHaveLength(3)
    expect(screen.getByRole("tab", { name: "Спека" })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: "Обзор" })).toHaveAttribute("aria-selected", "false")

    const panel = screen.getByRole("tabpanel")
    expect(panel).toHaveAttribute("aria-labelledby", screen.getByRole("tab", { name: "Спека" }).id)
    expect(screen.getByRole("tab", { name: "Спека" })).toHaveAttribute("aria-controls", panel.id)

    await user.tab()
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Спека" })).toHaveFocus()
    })
    expect(screen.getByRole("tab", { name: "Спека" })).toHaveAttribute("tabindex", "0")
    expect(screen.getByRole("tab", { name: "Обзор" })).toHaveAttribute("tabindex", "-1")

    await user.keyboard("{ArrowRight}")
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "План" })).toHaveAttribute("aria-selected", "true")
    })
    expect(screen.getByRole("tab", { name: "План" })).toHaveAttribute("tabindex", "0")
    expect(screen.getByRole("tab", { name: "Спека" })).toHaveAttribute("tabindex", "-1")
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "План" })).toHaveFocus()
    })
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      screen.getByRole("tab", { name: "План" }).id,
    )

    await user.keyboard("{ArrowLeft}")
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Спека" })).toHaveAttribute("aria-selected", "true")
    })
    await user.keyboard("{End}")
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "План" })).toHaveAttribute("aria-selected", "true")
    })
    await user.keyboard("{Home}")
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Обзор" })).toHaveAttribute("aria-selected", "true")
    })
    expect(screen.getByRole("tab", { name: "Обзор" })).toHaveAttribute("tabindex", "0")
  })

  it("shows the content of the selected tab", async () => {
    const user = userEvent.setup()
    render(<TabsHarness />)
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Спека интента")
    await user.click(screen.getByRole("tab", { name: "Обзор" }))
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Обзор интента")
  })
})
