import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { LandingPage } from "./LandingPage"
import { PublicLayout } from "../components/PublicLayout"
import { installApiMock } from "../test/apiMock"
import { renderWithProviders } from "../test/render"

const RU_H1 = "Скажите, что нужно. Получите проверенный код."
const EN_H1 = "Say what you need. Get verified code."
const RU_SUBTITLE =
  "Вы формулируете намерение в пространстве. Ассистент сам определяет проекты, команда агентов работает на вашей машине и заканчивает проверенным результатом."
const RU_DEMO_LABEL =
  "Иллюстрация: Intentra превращает намерение в организованный проверенный результат"
const LOGIN_HREF = "/api/auth/login?redirect=%2Fwork"

const renderLanding = async (locale: "ru" | "en" = "ru") => {
  await i18n.changeLanguage(locale)
  installApiMock({})
  return renderWithProviders(
    <PublicLayout>
      <LandingPage />
    </PublicLayout>,
  )
}

const region = (name: string) => screen.getByRole("region", { name })

afterEach(() => {
  window.localStorage.clear()
})

describe("LandingPage", () => {
  it("describes the universal promise without internal stages", async () => {
    await renderLanding("ru")

    const headings = screen.getAllByRole("heading", { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent(RU_H1)
    expect(screen.getByText(RU_SUBTITLE)).toBeInTheDocument()
    expect(screen.queryByText(/фронт-офис|спека|критик|pipeline/i)).toBeNull()
  })

  it("renders one h1 with the Pocket ID sign-in CTA and the guarantees", async () => {
    await renderLanding("ru")

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    const main = screen.getByRole("main")
    const signIns = within(main).getAllByRole("link", { name: "Войти через Pocket ID" })
    expect(signIns).toHaveLength(1)
    for (const link of signIns) expect(link).toHaveAttribute("href", LOGIN_HREF)
    expect(within(main).getByRole("link", { name: "Как это работает" })).toHaveAttribute(
      "href",
      "#how-it-works",
    )
    for (const guarantee of [
      "Код остаётся на вашей машине",
      "Без паролей",
      "RU / EN",
    ]) {
      expect(within(main).getByText(guarantee)).toBeInTheDocument()
    }
  })

  it("shows intention, organised work, progress and a result under an illustrative chip", async () => {
    await renderLanding("ru")

    expect(screen.getByText("Пример интерфейса")).toBeInTheDocument()
    expect(
      screen.getByText(
        "Запустить сайт-портфолио для моей студии — страницы, расписание и форма связи.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText("Intentra организовала работу")).toBeInTheDocument()
    for (const step of [
      "Намерение уточнено",
      "Работа выстроена",
      "Идёт сборка и проверка",
      "Результат готов к проверке",
    ]) {
      expect(screen.getByText(step)).toBeInTheDocument()
    }
    expect(screen.getAllByText("Готово")).toHaveLength(2)
    expect(screen.getByText("В работе")).toBeInTheDocument()
    expect(screen.getByText("В очереди")).toBeInTheDocument()

    const resultTitle = screen.getByRole("heading", { name: "Результат" })
    const resultPanel = resultTitle.closest(".p-landing-demo__result")
    expect(resultPanel).not.toBeNull()
    expect(
      within(resultPanel as HTMLElement).getAllByRole("listitem"),
    ).toHaveLength(3)
  })

  it("renders one screen with the hero and the four-step explanation", async () => {
    await renderLanding("ru")

    const ids = [...document.querySelectorAll("#main-content section")].map(
      (section) => section.id,
    )
    expect(ids).toEqual(["hero", "how-it-works"])
    for (const removed of ["problem", "new-way", "platform", "trust", "final-cta"]) {
      expect(document.getElementById(removed)).toBeNull()
    }

    expect(
      screen.getByRole("heading", { name: "Скажите, что нужно. Получите проверенный код." }),
    ).toBeInTheDocument()
    const how = region("Один объект, четыре действия")
    expect(within(how).getAllByRole("listitem")).toHaveLength(4)
    for (const [title, number] of [
      ["Сформулируйте намерение", "01"],
      ["Ответьте на решения", "02"],
      ["Следите за работой", "03"],
      ["Примите результат", "04"],
    ] as const) {
      expect(within(how).getByRole("heading", { name: title })).toBeInTheDocument()
      expect(within(how).getByText(number)).toBeInTheDocument()
    }
    expect(
      screen.queryByRole("heading", {
        name: "Инструменты стали быстрее. Дойти до результата по-прежнему приходится самому.",
      }),
    ).toBeNull()
  })

  it("renders the one-screen English labels", async () => {
    await renderLanding("en")

    expect(screen.getByRole("heading", { name: "One object, four actions" })).toBeInTheDocument()
    for (const title of [
      "State the intent",
      "Answer the decisions",
      "Watch the work",
      "Accept the result",
    ]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument()
    }
    for (const removed of ["The problem", "A new way to work", "Built for trust"]) {
      expect(screen.queryByText(removed)).toBeNull()
    }
  })

  it("keeps the public header brand, language, theme and sign-in", async () => {
    await renderLanding("ru")

    const banner = screen.getByRole("banner")
    expect(within(banner).getByRole("link", { name: "Intentra" })).toHaveAttribute("href", "/")
    const language = within(banner).getByRole("combobox", { name: "Язык интерфейса" })
    const theme = within(banner).getByRole("combobox", { name: "Тема" })
    expect(within(banner).getByRole("link", { name: "Войти" })).toHaveAttribute(
      "href",
      LOGIN_HREF,
    )

    fireEvent.change(language, { target: { value: "en" } })
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(EN_H1),
    )
    expect(window.localStorage.getItem("intentra.language")).toBe("en")

    fireEvent.change(theme, { target: { value: "light" } })
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"))
    expect(window.localStorage.getItem("intentra.theme")).toBe("light")
  })

  it("keeps landmarks, no live region and an accessible demo description", async () => {
    await renderLanding("ru")

    expect(screen.getByRole("banner")).toBeInTheDocument()
    expect(screen.getByRole("main")).toBeInTheDocument()
    expect(screen.getByRole("contentinfo")).toBeInTheDocument()
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(0)
    expect(screen.getByRole("figure", { name: RU_DEMO_LABEL })).toHaveAttribute(
      "aria-describedby",
      "landing-demo-description",
    )
    expect(screen.getByText(/Демонстрация окна Intentra/)).toBeInTheDocument()
  })

  it("marks the demo and avoids fake proof", async () => {
    await renderLanding("ru")

    const main = screen.getByRole("main")
    expect(screen.getByText("Пример интерфейса")).toBeVisible()
    expect(
      screen.queryByText("Примеры того, что можно делегировать, — не завершённые проекты."),
    ).toBeNull()
    const images = Array.from(main.querySelectorAll("img"))
    expect(images.length).toBeGreaterThan(0)
    for (const image of images) {
      expect(image.getAttribute("src")).toMatch(
        /^\/brand\/intentra-mark-(light|dark)\.png$/,
      )
      expect(image).toHaveAttribute("alt", "")
    }
    expect(
      screen.queryByText(
        /100\s?%|полн(ая|ой) автономност|полностью автономн|trusted by|отзыв(ы|ов) клиент/i,
      ),
    ).toBeNull()
  })
})
