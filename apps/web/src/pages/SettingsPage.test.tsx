import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { user } from "../test/fixtures"
import { renderWithProviders } from "../test/render"
import { SettingsPage } from "./SettingsPage"

describe("SettingsPage", () => {
  it("renders identity, language, theme and the animation switch", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    const view = userEvent.setup()
    renderWithProviders(<SettingsPage />)

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByText("Администратор организации")).toBeInTheDocument()
    expect(screen.getByText("Язык")).toBeInTheDocument()
    expect(screen.getByText("Тема")).toBeInTheDocument()
    expect(screen.getByText("Анимация")).toBeInTheDocument()
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
    expect(screen.getByText("Pocket ID")).toBeInTheDocument()
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(screen.getAllByRole("button", { name: "Русский" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "English" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Светлая" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Тёмная" }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole("button", { name: "Системная" }).length).toBeGreaterThan(0)

    await view.click(screen.getByRole("switch"))
    expect(window.localStorage.getItem("intentra.motion")).toBe("off")
    expect(document.documentElement.dataset.motion).toBe("off")
  })

  it("links to the notification channel settings", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
    renderWithProviders(<SettingsPage />)

    const link = await screen.findByRole("link", { name: "Каналы уведомлений" })
    expect(link).toHaveAttribute("href", "/settings/notifications")
  })
})
