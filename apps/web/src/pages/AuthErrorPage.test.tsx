import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PublicLayout } from "../components/PublicLayout"
import { i18n } from "../i18n"
import { renderWithProviders } from "../test/render"
import { AuthErrorPage } from "./AuthErrorPage"

describe("AuthErrorPage", () => {
  it("explains the callback error and offers retry and login", async () => {
    await i18n.changeLanguage("ru")
    renderWithProviders(
      <PublicLayout>
        <AuthErrorPage errorCode="AUTH_REQUIRED" />
      </PublicLayout>,
    )

    expect(
      await screen.findByRole("heading", { name: "Не удалось завершить вход" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Провайдер не подтвердил вход. Попробуйте войти снова.",
    )
    expect(screen.getByRole("link", { name: "Попробовать снова" })).toHaveAttribute(
      "href",
      "/api/auth/login?redirect=%2Foverview",
    )
    expect(screen.getByRole("link", { name: "Вернуться на страницу входа" })).toHaveAttribute(
      "href",
      "/login",
    )
  })
})
