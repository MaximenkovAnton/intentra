import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { LandingPage } from "./LandingPage"
import { PublicLayout } from "../components/PublicLayout"
import { installApiMock } from "../test/apiMock"
import { renderWithProviders } from "../test/render"

const RU_H1 = "Расскажите Intentra, чего вы хотите достичь."
const EN_H1 = "Tell Intentra what you want to achieve."
const RU_SUBTITLE =
  "От простых повседневных задач до сложных проектов. Intentra превращает ваши намерения в реальные, проверенные результаты — без необходимости управлять каждым шагом."
const RU_DEMO_LABEL =
  "Иллюстрация: Intentra превращает намерение в организованный проверенный результат"
const LOGIN_HREF = "/api/auth/login?redirect=%2Foverview"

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
    expect(screen.queryByText(/фронт-офис|спека|критик|агент|pipeline/i)).toBeNull()
  })

  it("renders one h1 with Get started and Sign in CTAs", async () => {
    await renderLanding("ru")

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    const main = screen.getByRole("main")
    const getStarted = within(main).getAllByRole("link", { name: "Начать работу" })
    expect(getStarted.length).toBeGreaterThan(0)
    for (const link of getStarted) expect(link).toHaveAttribute("href", "/register")
    expect(within(main).getByRole("link", { name: "Войти" })).toHaveAttribute("href", LOGIN_HREF)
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

  it("renders the seven sections in order with four steps, five levels and three principles", async () => {
    await renderLanding("ru")

    const ids = [...document.querySelectorAll("#main-content section")].map(
      (section) => section.id,
    )
    expect(ids).toEqual([
      "hero",
      "problem",
      "new-way",
      "how-it-works",
      "platform",
      "trust",
      "final-cta",
    ])

    for (const [title, label] of [
      [
        "Инструменты стали быстрее. Дойти до результата по-прежнему приходится самому.",
        "Проблема",
      ],
      ["Вы определяете результат. Дальше Intentra берёт это на себя.", "Новый способ работы"],
      ["Автономность, которую можно проверить.", "Создано для доверия"],
    ] as const) {
      expect(within(region(title)).getByText(label)).toBeInTheDocument()
    }

    expect(
      screen.getByRole("heading", {
        name: "Инструменты стали быстрее. Дойти до результата по-прежнему приходится самому.",
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", {
        name: "Вы определяете результат. Дальше Intentra берёт это на себя.",
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Одна платформа. Любые амбиции." }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Автономность, которую можно проверить." }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", {
        name: "Вы приносите намерение. Intentra доводит его до результата.",
      }),
    ).toBeInTheDocument()

    const how = region("Как это работает")
    expect(within(how).getAllByRole("listitem")).toHaveLength(4)
    for (const [title, number] of [
      ["Определите результат", "01"],
      ["Intentra берёт это на себя", "02"],
      ["Следите за прогрессом", "03"],
      ["Получите результат", "04"],
    ] as const) {
      expect(within(how).getByRole("heading", { name: title })).toBeInTheDocument()
      expect(within(how).getByText(number)).toBeInTheDocument()
    }

    const platform = region("Одна платформа. Любые амбиции.")
    expect(within(platform).getAllByRole("listitem")).toHaveLength(5)
    for (const level of [
      "Личное",
      "Контент и сайты",
      "Профессиональные команды",
      "Новый бизнес",
      "Программные продукты",
    ]) {
      expect(within(platform).getByText(level)).toBeInTheDocument()
    }
    expect(
      within(platform).getByText(
        "Примеры того, что можно делегировать, — не завершённые проекты.",
      ),
    ).toBeInTheDocument()

    const trust = region("Автономность, которую можно проверить.")
    for (const principle of ["Прогресс", "Контроль", "Проверка"]) {
      expect(within(trust).getByRole("heading", { name: principle })).toBeInTheDocument()
    }
  })

  it("renders the task-spec English section labels", async () => {
    await renderLanding("en")

    for (const label of ["The problem", "A new way to work", "Built for trust"]) {
      expect(screen.getByText(label)).toBeInTheDocument()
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

  it("marks every example and avoids fake proof", async () => {
    await renderLanding("ru")

    const main = screen.getByRole("main")
    expect(screen.getByText("Пример интерфейса")).toBeVisible()
    expect(
      screen.getByText("Примеры того, что можно делегировать, — не завершённые проекты."),
    ).toBeVisible()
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
