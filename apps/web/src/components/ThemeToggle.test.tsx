import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { ThemeProvider } from "../theme/ThemeProvider"
import { ThemeToggle } from "./ThemeToggle"

const installMatchMedia = (initialDark: boolean) => {
  const query = {
    matches: initialDark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  }
  vi.stubGlobal("matchMedia", () => query)
}

describe("ThemeToggle", () => {
  it("switches between light, dark and system", async () => {
    installMatchMedia(true)
    await i18n.changeLanguage("ru")
    const user = userEvent.setup()

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    )

    expect(document.documentElement.dataset.theme).toBe("dark")
    const select = screen.getByRole("combobox", { name: "Тема" })
    const options = screen.getAllByRole("option")
    expect(options).toHaveLength(3)
    expect(screen.getByRole("option", { name: "Светлая" })).toHaveAttribute("value", "light")
    expect(screen.getByRole("option", { name: "Тёмная" })).toHaveAttribute("value", "dark")
    expect(screen.getByRole("option", { name: "Системная" })).toHaveAttribute("value", "system")

    await user.selectOptions(select, "light")
    expect(document.documentElement.dataset.theme).toBe("light")
    expect(window.localStorage.getItem("intentra.theme")).toBe("light")

    await user.selectOptions(select, "system")
    expect(document.documentElement.dataset.theme).toBe("dark")
    expect(window.localStorage.getItem("intentra.theme")).toBe("system")

    await user.selectOptions(select, "dark")
    expect(document.documentElement.dataset.theme).toBe("dark")
    expect(window.localStorage.getItem("intentra.theme")).toBe("dark")
  })
})
