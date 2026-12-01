import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { PublicLayout } from "../components/PublicLayout"
import { i18n } from "../i18n"
import { renderWithProviders } from "../test/render"
import { LoginPage } from "./LoginPage"

describe("LoginPage", () => {
  it("carries a sanitized returnTo into the Pocket ID link", async () => {
    await i18n.changeLanguage("ru")
    const user = userEvent.setup()
    const view = renderWithProviders(
      <PublicLayout>
        <LoginPage />
      </PublicLayout>,
    )

    expect(await screen.findByRole("heading", { name: "Вход в Intentra" })).toBeInTheDocument()
    const panelText = view.container.textContent ?? ""
    expect(panelText).not.toContain("Вернуться на страницу входа")
    expect(panelText).not.toContain("/today")
    expect(screen.getByRole("link", { name: "Войти через Pocket ID" })).toHaveAttribute(
      "href",
      "/api/auth/login?redirect=%2Foverview",
    )
    expect(screen.getByText(/Пароль не запрашивается/)).toBeInTheDocument()
    expect(document.querySelector('input[type="password"]')).toBeNull()

    await user.selectOptions(screen.getByLabelText("Язык интерфейса"), "en")
    expect(document.documentElement.lang).toBe("en")
    expect(window.localStorage.getItem("intentra.language")).toBe("en")

    view.unmount()
    await i18n.changeLanguage("ru")

    renderWithProviders(
      <PublicLayout>
        <LoginPage returnTo="/intents/abc?project=alpha" />
      </PublicLayout>,
    )
    expect(
      screen.getAllByRole("link", { name: "Войти через Pocket ID" }).at(-1),
    ).toHaveAttribute("href", "/api/auth/login?redirect=%2Fintents%2Fabc%3Fproject%3Dalpha")
  })
})
