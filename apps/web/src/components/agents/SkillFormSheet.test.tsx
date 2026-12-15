import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import type { CreateSkillInput, UpdateSkillInput } from "../../api/types"
import { skill } from "../../test/fixtures"
import { renderWithProviders } from "../../test/render"
import { SkillFormSheet } from "./SkillFormSheet"

const setup = (options: { skill?: typeof skill } = {}) => {
  const onCreate = vi.fn(async (_input: CreateSkillInput) => undefined)
  const onUpdate = vi.fn(async (_input: UpdateSkillInput) => undefined)
  const onOpenChange = vi.fn()
  renderWithProviders(
    <SkillFormSheet
      open
      onOpenChange={onOpenChange}
      skill={options.skill}
      onCreate={onCreate}
      onUpdate={onUpdate}
    />,
  )
  return { onCreate, onUpdate, onOpenChange, user: userEvent.setup() }
}

describe("SkillFormSheet", () => {
  it("requires a title and enforces the 200 and 8192 limits", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))
    expect(screen.getByText("Укажите название скилла.")).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()

    fireEvent.change(within(sheet).getByLabelText("Название"), {
      target: { value: "t".repeat(201) },
    })
    fireEvent.change(within(sheet).getByLabelText("Описание"), {
      target: { value: "d".repeat(201) },
    })
    fireEvent.change(within(sheet).getByLabelText("Тело"), {
      target: { value: "b".repeat(8193) },
    })
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(screen.getByText("Название не длиннее 200 символов.")).toBeInTheDocument()
    expect(screen.getByText("Описание не длиннее 200 символов.")).toBeInTheDocument()
    expect(screen.getByText("Тело не длиннее 8192 символов.")).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it("creates a skill with the contract body", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    await user.type(within(sheet).getByLabelText("Slug"), "react-19")
    await user.type(within(sheet).getByLabelText("Название"), "React 19")
    await user.type(within(sheet).getByLabelText("Описание"), "React rules")
    await user.type(within(sheet).getByLabelText("Тело"), "Use hooks.")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(onCreate).toHaveBeenCalledWith({
      slug: "react-19",
      title: "React 19",
      description: "React rules",
      body: "Use hooks.",
      sourceUrl: null,
    })
  })

  it("validates and sends an https source URL", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    await user.type(within(sheet).getByLabelText("Slug"), "react-19")
    await user.type(within(sheet).getByLabelText("Название"), "React 19")
    await user.type(within(sheet).getByLabelText("Тело"), "Use hooks.")
    const source = within(sheet).getByLabelText("URL источника")
    await user.type(source, "http://example.com/SKILL.md")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))
    expect(screen.getByText("Укажите HTTPS-адрес.")).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()

    await user.clear(source)
    await user.type(source, "https://example.com/SKILL.md")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))
    expect(onCreate).toHaveBeenCalledWith({
      slug: "react-19",
      title: "React 19",
      description: "",
      body: "Use hooks.",
      sourceUrl: "https://example.com/SKILL.md",
    })
  })

  it("does not send a slug when editing a skill", async () => {
    await i18n.changeLanguage("ru")
    const { onUpdate, user } = setup({ skill })
    const sheet = screen.getByRole("dialog")

    const title = within(sheet).getByLabelText("Название")
    await user.clear(title)
    await user.type(title, "React 19 rules")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(onUpdate).toHaveBeenCalledWith({
      title: "React 19 rules",
      description: "Spring rules",
      body: "Use beans.",
      sourceUrl: null,
    })
    const payload = onUpdate.mock.calls[0]?.[0]
    expect(payload).not.toHaveProperty("slug")
  })
})
