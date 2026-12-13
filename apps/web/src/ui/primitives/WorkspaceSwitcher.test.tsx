import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it, vi } from "vitest"
import { WorkspaceSwitcher } from "./WorkspaceSwitcher"
import type { WorkspaceSwitcherOption } from "./WorkspaceSwitcher"

const shellCss = readFileSync(resolve(process.cwd(), "src/styles/shell.css"), "utf8")

const WORKSPACES: WorkspaceSwitcherOption[] = [
  { key: "platform", name: "Платформа", roleLabel: "Владелец", projectsLabel: "4 проекта" },
  { key: "design", name: "Дизайн-система", roleLabel: "Редактор", projectsLabel: "1 проект" },
  { key: "memory", name: "Память", roleLabel: "Читатель", projectsLabel: "2 проекта" },
]

const renderSwitcher = (onSelect: (key: string) => void = () => undefined) =>
  render(
    <WorkspaceSwitcher
      workspaces={WORKSPACES}
      activeKey="platform"
      onSelect={onSelect}
      triggerName="Пространство"
      triggerRole="Владелец"
      searchPlaceholder="Найти пространство"
      emptyText="Ничего не нашлось"
      closeLabel="Закрыть"
    />,
  )

const openSwitcher = async (onSelect: (key: string) => void = () => undefined) => {
  const user = userEvent.setup()
  renderSwitcher(onSelect)
  const trigger = screen.getByRole("button", { name: /Пространство/ })
  await user.click(trigger)
  const search = await screen.findByRole("combobox", { name: "Найти пространство" })
  return { user, trigger, search }
}

describe("WorkspaceSwitcher", () => {
  it("filters the list from the search field case-insensitively", async () => {
    const { user, search } = await openSwitcher()

    await user.type(search, "дизайн")

    const options = screen.getAllByRole("option")
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent("Дизайн-система")
    expect(search).toHaveAttribute("aria-activedescendant", options[0]?.id)
  })

  it("moves the active option with the arrow, Home and End keys", async () => {
    const { user, search } = await openSwitcher()
    const ids = () => screen.getAllByRole("option").map((option) => option.id)
    await user.click(search)

    expect(search).toHaveAttribute("aria-activedescendant", ids()[0])

    for (const [key, index] of [
      ["{ArrowDown}", 1],
      ["{ArrowDown}", 2],
      ["{End}", 2],
      ["{Home}", 0],
      ["{ArrowUp}", 0],
    ] as const) {
      await user.keyboard(key)
      expect(search).toHaveAttribute("aria-activedescendant", ids()[index])
    }
  })

  it("selects the active option with Enter and returns focus to the trigger", async () => {
    const onSelect = vi.fn()
    const { user, trigger, search } = await openSwitcher(onSelect)

    await user.click(search)
    await user.keyboard("{ArrowDown}{Enter}")

    expect(onSelect).toHaveBeenCalledWith("design")
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it("closes on Escape and returns focus to the trigger", async () => {
    const { user, trigger, search } = await openSwitcher()
    expect(search).toHaveAttribute("aria-expanded", "true")

    await user.keyboard("{Escape}")

    expect(screen.queryByRole("listbox")).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it("ships a stylesheet that matches the markup it renders", async () => {
    const { user, search } = await openSwitcher()
    const rendered = new Set<string>()
    const collect = () => {
      document.querySelectorAll<HTMLElement>("[class]").forEach((element) => {
        element.classList.forEach((name) => rendered.add(name))
      })
    }
    collect()

    const list = screen.getByRole("listbox")
    expect(list).toHaveClass("p-workspace-switcher__list")
    expect(shellCss).toContain(".p-workspace-switcher__list {")

    const selected = screen
      .getAllByRole("option")
      .find((option) => option.getAttribute("aria-selected") === "true")
    expect(selected).toBeDefined()
    expect(shellCss).toContain('.p-workspace-switcher__option[aria-selected="true"]')
    expect(shellCss).not.toContain(".p-workspace-switcher__option[aria-current")

    await user.type(search, "zzz")
    collect()

    const declared = new Set(
      [...shellCss.matchAll(/\.(p-workspace-switcher(?:__[a-z-]+)?)/g)].map((match) => match[1]),
    )
    expect([...declared].filter((name) => !rendered.has(name ?? ""))).toEqual([])
  })
})
