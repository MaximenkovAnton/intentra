import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import type { CreateAgentBody } from "../../api/types"
import { agent, skill } from "../../test/fixtures"
import { renderWithProviders } from "../../test/render"
import { AgentFormSheet } from "./AgentFormSheet"
import type { AgentUpdatePayload } from "./AgentFormSheet"

const skills = [
  skill,
  ...Array.from({ length: 20 }, (_, index) => ({
    ...skill,
    id: `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`,
    slug: `skill-${String(index)}`,
    title: `Skill ${String(index)}`,
  })),
]

const setup = (options: { agent?: typeof agent; skills?: typeof skills } = {}) => {
  const onCreate = vi.fn(async (_input: CreateAgentBody) => undefined)
  const onUpdate = vi.fn(async (_payload: AgentUpdatePayload) => undefined)
  const onOpenChange = vi.fn()
  const view = renderWithProviders(
    <AgentFormSheet
      open
      onOpenChange={onOpenChange}
      agent={options.agent}
      skills={options.skills ?? skills}
      onCreate={onCreate}
      onUpdate={onUpdate}
    />,
  )
  return { onCreate, onUpdate, onOpenChange, view, user: userEvent.setup() }
}

describe("AgentFormSheet", () => {
  it("requires slug, role, title and goal", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()

    await user.click(screen.getByRole("button", { name: "Сохранить" }))

    expect(screen.getByText("Slug: строчные латинские буквы, цифры и дефис, 1–64 символа.")).toBeInTheDocument()
    expect(screen.getByText("Укажите название агента.")).toBeInTheDocument()
    expect(screen.getByText("Укажите роль агента.")).toBeInTheDocument()
    expect(screen.getByText("Укажите цель агента.")).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it.each([
    ["uppercase", "Java Dev"],
    ["underscore", "Java_dev"],
    ["leading hyphen", "-java-dev"],
    ["over 64 characters", "a".repeat(65)],
  ])("rejects a slug with %s without creating an agent", async (_case, slug) => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    fireEvent.change(within(sheet).getByLabelText("Slug"), { target: { value: slug } })
    fireEvent.change(within(sheet).getByLabelText("Название"), { target: { value: "Java dev" } })
    fireEvent.change(within(sheet).getByLabelText("Роль"), { target: { value: "Implementer" } })
    fireEvent.change(within(sheet).getByLabelText("Цель"), {
      target: { value: "Write Java services" },
    })
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(
      screen.getByText("Slug: строчные латинские буквы, цифры и дефис, 1–64 символа."),
    ).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it("accepts the longest valid slug", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    const slug = "a".repeat(64)
    fireEvent.change(within(sheet).getByLabelText("Slug"), { target: { value: slug } })
    fireEvent.change(within(sheet).getByLabelText("Название"), { target: { value: "Java dev" } })
    fireEvent.change(within(sheet).getByLabelText("Роль"), { target: { value: "Implementer" } })
    fireEvent.change(within(sheet).getByLabelText("Цель"), {
      target: { value: "Write Java services" },
    })
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ slug }))
  })

  it("enforces the agent field limits", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    fireEvent.change(within(sheet).getByLabelText("Slug"), { target: { value: "java-dev" } })
    fireEvent.change(within(sheet).getByLabelText("Название"), { target: { value: "t".repeat(121) } })
    fireEvent.change(within(sheet).getByLabelText("Роль"), { target: { value: "r".repeat(121) } })
    fireEvent.change(within(sheet).getByLabelText("Описание"), { target: { value: "d".repeat(501) } })
    fireEvent.change(within(sheet).getByLabelText("Цель"), { target: { value: "g".repeat(8001) } })
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(screen.getByText("Название не длиннее 120 символов.")).toBeInTheDocument()
    expect(screen.getByText("Роль не длиннее 120 символов.")).toBeInTheDocument()
    expect(screen.getByText("Описание не длиннее 500 символов.")).toBeInTheDocument()
    expect(screen.getByText("Цель не длиннее 8000 символов.")).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it("sends the selected stages and stacks in contract order", async () => {
    await i18n.changeLanguage("ru")
    const { onCreate, user } = setup()
    const sheet = screen.getByRole("dialog")

    await user.type(within(sheet).getByLabelText("Slug"), "java-dev")
    await user.type(within(sheet).getByLabelText("Название"), "Java dev")
    await user.type(within(sheet).getByLabelText("Роль"), "Implementer")
    await user.type(within(sheet).getByLabelText("Цель"), "Write Java services")
    await user.click(within(sheet).getByRole("checkbox", { name: "Сборка" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "Приём" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "Java" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "React" }))
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(onCreate).toHaveBeenCalledWith({
      slug: "java-dev",
      title: "Java dev",
      role: "Implementer",
      description: "",
      goal: "Write Java services",
      stages: ["intake", "build"],
      stacks: ["react", "java"],
      skillSlugs: [],
      enabled: true,
    })
  })

  it("detaches only bindings the form rendered and the admin unchecked", async () => {
    await i18n.changeLanguage("ru")
    const boundAgent = { ...agent, skillSlugs: ["spring-boot", "java-advanced"] }
    const { onUpdate, user } = setup({ agent: boundAgent, skills: [skill] })
    const sheet = screen.getByRole("dialog")

    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    const payload = onUpdate.mock.calls[0]?.[0]
    if (payload === undefined) throw new Error("expected an update")
    expect(payload.body.skillSlugs).toEqual([])
    expect(payload.detach).toEqual([])
  })

  it("does not send a slug when editing and caps skills at 20", async () => {
    await i18n.changeLanguage("ru")
    const { onUpdate, user } = setup({ agent })
    const sheet = screen.getByRole("dialog")

    for (const entry of skills.slice(1, 20)) {
      await user.click(within(sheet).getByRole("checkbox", { name: entry.title }))
    }
    const remaining = skills[20]
    if (remaining === undefined) throw new Error("expected the 21st skill")
    await user.click(within(sheet).getByRole("checkbox", { name: remaining.title }))
    expect(within(sheet).getByRole("checkbox", { name: remaining.title })).not.toBeChecked()
    expect(screen.getByText("У агента не больше 20 скиллов.")).toBeInTheDocument()

    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(onUpdate).toHaveBeenCalledTimes(1)
    const payload = onUpdate.mock.calls[0]?.[0]
    if (payload === undefined) throw new Error("expected an update")
    expect("slug" in payload.body).toBe(false)
    expect(payload.body.stages).toEqual(["build"])
    expect(payload.body.stacks).toEqual(["java"])
  })
})
