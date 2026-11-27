import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { PublicLayout } from "../components/PublicLayout"
import { LandingPage } from "./LandingPage"

describe("LandingPage", () => {
  it("renders the hero, the static live card, the three steps and privacy", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({})
    renderWithProviders(
      <PublicLayout>
        <LandingPage />
      </PublicLayout>,
    )

    const headings = screen.getAllByRole("heading", { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent("Скажите, что нужно. Получите проверенный код.")

    expect(screen.getByText("идёт сборка")).toBeInTheDocument()
    expect(screen.getByText("02:14")).toBeInTheDocument()
    expect(screen.getByText("3 из 4")).toBeInTheDocument()
    expect(screen.getByText("Скажите словами")).toBeInTheDocument()
    expect(screen.getByText("Система проверяет себя")).toBeInTheDocument()
    expect(screen.getByText("Примите результат")).toBeInTheDocument()
    expect(screen.getByText("Код, диффы и логи не покидают вашу машину")).toBeInTheDocument()
    expect(screen.getByText("Вход без паролей — Pocket ID")).toBeInTheDocument()

    expect(document.querySelectorAll("[aria-live]")).toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input.url).includes("/api/search")),
    ).toHaveLength(0)
  })
})
