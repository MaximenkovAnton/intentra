import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import catalogue from "../generated/cli-catalogue.json"
import { i18n } from "../i18n"
import { installApiMock } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { CliPage } from "./CliPage"

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")

const PATHS = catalogue.groups.flatMap((group) => group.commands.map((command) => command.path))
const commandOf = (path: string): string => `intentra ${path}`

const sectionOf = (heading: string): HTMLElement => {
  const headingElement = screen.getByRole("heading", { name: heading })
  const section = headingElement.closest("section")
  if (section === null) throw new Error(`no section around ${heading}`)
  return section
}

const copyButtonOf = (path: string): HTMLElement => {
  const row = screen.getByText(commandOf(path)).closest("li")
  if (row === null) throw new Error(`no row around ${path}`)
  return within(row).getByRole("button", { name: "Скопировать" })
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
  it("renders the shipped command tree from the generated catalogue", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({})
    renderWithProviders(<CliPage />)

    const webTarget = `${window.location.origin}/work`

    expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Дерево команд" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: webTarget })).toHaveAttribute("href", webTarget)

    const rendered = screen
      .getAllByRole("listitem")
      .map((row) => row.querySelector("code")?.textContent)
    expect(rendered).toEqual(PATHS.map(commandOf))

    const summaries = new Map(
      catalogue.groups.flatMap((group) =>
        group.commands.map((command) => [commandOf(command.path), command.summary] as const),
      ),
    )
    for (const row of screen.getAllByRole("listitem")) {
      expect(row.textContent).toContain(summaries.get(row.querySelector("code")?.textContent ?? ""))
    }

    for (const group of catalogue.groups) {
      expect(screen.getByRole("heading", { name: group.name, level: 3 }), group.name).toBeInTheDocument()
    }

    for (const command of ["intentra open", "intentra retry", "intentra work --workspace"]) {
      expect(screen.queryByText(command), command).not.toBeInTheDocument()
    }

    expect(screen.getAllByRole("button", { name: "Скопировать" })).toHaveLength(PATHS.length)

    const exitCodes = sectionOf("Коды выхода")
    for (const code of ["0", "1", "2", "3", "4", "5", "6", "7", "8"]) {
      expect(within(exitCodes).getByText(code), code).toBeInTheDocument()
    }
    expect(within(exitCodes).getByText("Успех")).toBeInTheDocument()
    expect(within(exitCodes).getByText("Конфликт состояния")).toBeInTheDocument()
  })

  it("copies the real command of its own row", async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    })
    await i18n.changeLanguage("ru")
    installApiMock({})
    renderWithProviders(<CliPage />)

    const path = PATHS[0]
    if (path === undefined) throw new Error("the catalogue is empty")
    const row = screen.getByText(commandOf(path)).closest("li")

    await act(async () => {
      fireEvent.click(copyButtonOf(path))
    })

    expect(writeText).toHaveBeenCalledWith(commandOf(path))
    expect(within(row as HTMLElement).getByRole("button", { name: "Скопировано" })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(within(row as HTMLElement).getByRole("button", { name: "Скопировать" })).toBeInTheDocument()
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

  it("renders the command tree in English", async () => {
    await i18n.changeLanguage("en")
    installApiMock({})
    renderWithProviders(<CliPage />)

    expect(screen.getByRole("heading", { name: "CLI", level: 1 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Command tree" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "intent", level: 3 })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Exit codes" })).toBeInTheDocument()
  })
})
