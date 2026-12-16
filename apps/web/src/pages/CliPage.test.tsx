import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { CliPage } from "./CliPage"

const INTENT_ID = "00000000-0000-4000-8000-000000000142"
const QUESTION_ID = "00000000-0000-4000-8000-000000000143"
const FAILED_INTENT_ID = "00000000-0000-4000-8000-000000000131"
const OPEN_TARGET = `/intents/${INTENT_ID}?q=${QUESTION_ID}`
const ANSWER_TARGET = `/intents/${INTENT_ID}`
const ANSWER_COMMAND = `intentra intent answer ${INTENT_ID} --escalation ${QUESTION_ID} --option project-folder`

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  Object.defineProperty(navigator, "clipboard", {
    ...(clipboard ?? { value: undefined }),
    configurable: true,
  })
})

describe("CliPage", () => {
  it("renders the four-job transcript and the command cards", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({})
    renderWithProviders(<CliPage />)

    expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Транскрипт" })).toBeInTheDocument()
    const transcript = screen.getByRole("region", { name: "Пример вывода CLI" })
    for (const command of [
      "intentra work --workspace platform",
      `intentra intent show ${INTENT_ID}`,
      ANSWER_COMMAND,
      `intentra intent retry ${FAILED_INTENT_ID}`,
    ]) {
      expect(within(transcript).getByText(command, { exact: true })).toBeInTheDocument()
    }

    const origin = window.location.origin
    const webTarget = `${origin}/work`
    expect(screen.getByRole("link", { name: webTarget })).toHaveAttribute("href", webTarget)
    expect(
      within(transcript).getByRole("link", { name: OPEN_TARGET }),
    ).toHaveAttribute("href", `${origin}${OPEN_TARGET}`)
    expect(
      within(transcript).getByRole("link", { name: ANSWER_TARGET }),
    ).toHaveAttribute("href", `${origin}${ANSWER_TARGET}`)

    for (const title of ["Создать", "Увидеть", "Ответить", "Восстановить", "Помнить", "Ещё", "Для машин"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument()
    }
    for (const command of [
      'intentra intent create --title "Выгрузка в Markdown" --statement "Выгрузить интенты в Markdown"',
      'intentra memory search "экспорт"',
      "intentra runner list",
      "intentra help",
    ]) {
      expect(screen.getByText(command, { exact: true })).toBeInTheDocument()
    }
    expect(screen.getAllByText(ANSWER_COMMAND, { exact: true })).toHaveLength(2)
    expect(screen.getByText(/--option или --text/)).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Дерево команд" })).toBeNull()

    const text = document.body.textContent ?? ""
    for (const stale of [
      "INT-142",
      "INT-131",
      "i-markdown",
      "intentra open ",
      "intentra answer ",
      "intentra retry ",
      "intentra new ",
      "intentra runners ",
      "intentra memory --workspace",
    ]) {
      expect(text).not.toContain(stale)
    }
    expect(text).toContain("00000000-0000-4000-8000-000000000143")

    const exitCodes = screen.getByRole("heading", { name: "Коды выхода" }).closest("section")
    expect(exitCodes).not.toBeNull()
    expect(within(exitCodes as HTMLElement).getByText("Конфликт состояния")).toBeInTheDocument()
    expect(within(exitCodes as HTMLElement).getByText("8")).toBeInTheDocument()
  })

  it("copies a command and resets the label", async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    })
    await i18n.changeLanguage("ru")
    installApiMock({})
    renderWithProviders(<CliPage />)

    const command = 'intentra memory search "экспорт"'
    const chip = screen.getByText(command).closest(".p-codechip")
    if (chip === null) throw new Error("no code chip around the command")

    await act(async () => {
      fireEvent.click(within(chip as HTMLElement).getByRole("button", { name: "Скопировать" }))
    })

    expect(writeText).toHaveBeenCalledWith(command)
    expect(
      within(chip as HTMLElement).getByRole("button", { name: "Скопировано" }),
    ).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(
      within(chip as HTMLElement).getByRole("button", { name: "Скопировать" }),
    ).toBeInTheDocument()
  })

  it("makes no API request", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({})
    renderWithProviders(<CliPage />)

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("renders the transcript in English", async () => {
    await i18n.changeLanguage("en")
    installApiMock({})
    renderWithProviders(<CliPage />)

    expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Transcript" })).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "CLI output example" })).toBeInTheDocument()
    expect(screen.getByText(/--option or --text/)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "For machines" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Exit codes" })).toBeInTheDocument()
  })
})
