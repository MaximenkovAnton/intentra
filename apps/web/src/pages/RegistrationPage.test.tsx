import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { RegistrationPage } from "./RegistrationPage"
import { renderWithProviders } from "../test/render"

describe("RegistrationPage", () => {
  it("renders one h1 with a closed-registration notice, Pocket ID sign-in and a back link", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(<RegistrationPage />)

    const headings = screen.getAllByRole("heading", { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent("Регистрация")

    expect(screen.getByRole("note")).toHaveTextContent("Регистрация пока закрыта")
    expect(screen.getByRole("link", { name: "Войти через Pocket ID" })).toHaveAttribute(
      "href",
      "/api/auth/login?redirect=%2Foverview",
    )
    expect(screen.getByRole("link", { name: "На главную" })).toHaveAttribute("href", "/")
    expect(document.querySelectorAll("form")).toHaveLength(0)
  })
})
