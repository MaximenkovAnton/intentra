import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { installApiMock } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { CliPage } from "./CliPage"

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")

const sectionOf = (heading: string): HTMLElement => {
  const headingElement = screen.getByRole("heading", { name: heading })
  const section = headingElement.closest("section")
  if (section === null) throw new Error(`no section around ${heading}`)
  return section
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  Object.defineProperty(navigator, "clipboard", {
    ...(clipboard ?? { value: undefined }),
    configurable: true,
  })
})

describe("CliPage", () => {
  it("renders the transcript, the exit codes and the exact web target", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({})
    renderWithProviders(<CliPage />)

    const webTarget = `${window.location.origin}/work`

    expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    expect(screen.getByText("Терминал · тот же продукт")).toBeInTheDocument()
    expect(screen.getByText("Четыре задачи теми же словами.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: webTarget })).toHaveAttribute("href", webTarget)

    for (const command of [
      "intentra work --workspace platform",
      "intentra open INT-142",
      "intentra answer INT-142",
      "intentra retry INT-131",
      "intentra runners --workspace platform",
      "intentra memory --workspace platform",
      "intentra help",
      "intentra work --workspace platform --json",
      "intentra work --workspace platform --no-color",
    ]) {
      expect(screen.getByText(command), command).toBeInTheDocument()
    }

    expect(screen.getAllByRole("button", { name: "Скопировать" })).toHaveLength(9)

    const exitCodes = sectionOf("Коды выхода")
    for (const code of ["0", "1", "2", "3", "4", "5", "6", "7", "8"]) {
      expect(within(exitCodes).getByText(code), code).toBeInTheDocument()
    }
    expect(within(exitCodes).getByText("Успех")).toBeInTheDocument()
    expect(within(exitCodes).getByText("Конфликт состояния")).toBeInTheDocument()

    const workTranscript = sectionOf("Работа").querySelector("pre")
    expect(workTranscript?.textContent).toContain(webTarget)
  })

  it("copies the command of its own block", async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    })
    await i18n.changeLanguage("ru")
    installApiMock({})
    renderWithProviders(<CliPage />)

    const work = sectionOf("Работа")
    const copy = within(work).getByRole("button", { name: "Скопировать" })
    await act(async () => {
      fireEvent.click(copy)
    })

    expect(writeText).toHaveBeenCalledWith("intentra work --workspace platform")
    expect(within(work).getByRole("button", { name: "Скопировано" })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(within(work).getByRole("button", { name: "Скопировать" })).toBeInTheDocument()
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

  it("renders the terminal transcript in English", async () => {
    await i18n.changeLanguage("en")
    installApiMock({})
    renderWithProviders(<CliPage />)

    expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    expect(screen.getByText("Terminal · the same product")).toBeInTheDocument()
    expect(screen.getByText("intentra answer INT-142")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Exit codes" })).toBeInTheDocument()
  })
})
