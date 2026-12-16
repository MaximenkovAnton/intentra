import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import type { RouteHandler } from "../test/apiMock"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  adminMeContext,
  adminUser,
  agent,
  agentId,
  fallbackAgent,
  meContext,
  reactSkill,
  skill,
  skillId,
} from "../test/fixtures"
import { renderWithProviders } from "../test/render"
import { renderApp } from "../test/render"
import { AgentsPage } from "./AgentsPage"

type RecordedRequest = {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
}

type Catalogue = {
  agents: Array<Record<string, unknown>>
  skills: Array<Record<string, unknown>>
  nextCursor: string | null
  skillsNextCursor: string | null
}

const installAdminApi = (
  initial: Partial<Catalogue> = {},
  overrides: Record<string, RouteHandler> = {},
) => {
  const state: Catalogue = {
    agents: [...(initial.agents ?? [])],
    skills: [...(initial.skills ?? [])],
    nextCursor: initial.nextCursor ?? null,
    skillsNextCursor: initial.skillsNextCursor ?? null,
  }
  const recorded: RecordedRequest[] = []
  let createdSkill = 0

  const handle =
    (handler: (request: Request, body: unknown) => Response | Promise<Response>): RouteHandler =>
    async (request) => {
      const url = new URL(request.url, "http://localhost")
      let body: unknown = null
      if (request.method !== "GET" && request.method !== "DELETE") {
        body = await request.clone().json().catch(() => null)
      }
      recorded.push({
        method: request.method.toUpperCase(),
        path: url.pathname,
        query: url.searchParams,
        body,
      })
      return handler(request, body)
    }

  const findAgent = (id: string): Record<string, unknown> | undefined =>
    state.agents.find((entry) => entry.id === id)

  const mergeSkills = (current: unknown, added: unknown): unknown => {
    if (!Array.isArray(added)) return current
    return [...new Set([...(Array.isArray(current) ? current : []), ...added])]
  }

  const fetchMock = installApiMock({
    "GET /api/auth/me": () => jsonResponse(adminUser),
    "GET /api/me/context": () => jsonResponse(adminMeContext),
    "GET /api/notifications": () =>
      jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
    "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    "GET /api/admin/agents": handle(() =>
      jsonResponse({ items: state.agents, nextCursor: state.nextCursor }),
    ),
    "GET /api/admin/skills": handle(() =>
      jsonResponse({ items: state.skills, nextCursor: state.skillsNextCursor }),
    ),
    "POST /api/admin/agents": handle((_request, body) => {
      const input = body as Record<string, unknown>
      const created = {
        ...input,
        id: agentId,
        builtin: false,
        fallback: false,
        runs: 0,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }
      state.agents = [...state.agents, created]
      return jsonResponse(created, 201)
    }),
    [`PATCH /api/admin/agents/${agentId}`]: handle((_request, body) => {
      const input = body as Record<string, unknown>
      const current = findAgent(agentId)
      if (current === undefined) {
        return jsonResponse({ code: "NOT_FOUND", message: "missing" }, 404)
      }
      const updated = {
        ...current,
        ...input,
        skillSlugs: mergeSkills(current.skillSlugs, input.skillSlugs),
      }
      state.agents = state.agents.map((entry) => (entry.id === agentId ? updated : entry))
      return jsonResponse(updated)
    }),
    [`DELETE /api/admin/agents/${agentId}`]: handle(() => {
      state.agents = state.agents.filter((entry) => entry.id !== agentId)
      return new Response(null, { status: 204 })
    }),
    [`DELETE /api/admin/agents/${agentId}/skills/spring-boot`]: handle(() => {
      state.agents = state.agents.map((entry) =>
        entry.id === agentId
          ? { ...entry, skillSlugs: (entry.skillSlugs as string[]).filter((slug) => slug !== "spring-boot") }
          : entry,
      )
      return new Response(null, { status: 204 })
    }),
    "POST /api/admin/skills": handle((_request, body) => {
      const input = body as Record<string, unknown>
      createdSkill += 1
      const created = {
        ...input,
        id: `00000000-0000-4000-8000-00000000004${String(createdSkill)}`,
        builtin: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }
      state.skills = [...state.skills, created]
      return jsonResponse(created, 201)
    }),
    [`PATCH /api/admin/skills/${skillId}`]: handle((_request, body) => {
      const current = state.skills.find((entry) => entry.id === skillId)
      if (current === undefined) {
        return jsonResponse({ code: "NOT_FOUND", message: "missing" }, 404)
      }
      const updated = { ...current, ...(body as Record<string, unknown>) }
      state.skills = state.skills.map((entry) => (entry.id === skillId ? updated : entry))
      return jsonResponse(updated)
    }),
    [`POST /api/admin/skills/${skillId}/refresh-source`]: handle(() => {
      const current = state.skills.find((entry) => entry.id === skillId)
      if (current === undefined) {
        return jsonResponse({ code: "NOT_FOUND", message: "missing" }, 404)
      }
      const updated = {
        ...current,
        body: "Use beans from the source.",
        sourceUpdatedAt: "2026-12-15T12:00:00.000Z",
      }
      state.skills = state.skills.map((entry) => (entry.id === skillId ? updated : entry))
      return jsonResponse(updated)
    }),
    [`DELETE /api/admin/skills/${skillId}`]: handle(() => {
      state.skills = state.skills.filter((entry) => entry.id !== skillId)
      return new Response(null, { status: 204 })
    }),
    ...overrides,
  })

  return { fetchMock, state, recorded }
}

const requests = (recorded: RecordedRequest[], method: string, path: string) =>
  recorded.filter((entry) => entry.method === method && entry.path === path)

const openAgentForm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: "Добавить агента" }))
  return screen.findByRole("dialog", { name: "Новый агент" })
}

const openSkillsTab = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("tab", { name: "Скиллы" }))
}

const rowGroup = async (title: string): Promise<HTMLElement> => {
  const node = (await screen.findAllByText(title)).find((element) =>
    element.classList.contains("p-intent-row__title"),
  )
  expect(node, `row ${title}`).toBeDefined()
  return (node as HTMLElement).closest(".p-intent-row-item") as HTMLElement
}

const expandRow = async (
  user: ReturnType<typeof userEvent.setup>,
  group: HTMLElement,
): Promise<void> => {
  await user.click(within(group).getByRole("button", { name: "Показать детали" }))
}

const requestsTo = (fetchMock: ReturnType<typeof installApiMock>, path: string) =>
  fetchMock.mock.calls.filter(
    ([request]) => new URL(request.url, "http://localhost").pathname === path,
  )

describe("AgentsPage", () => {
  it("renders the catalogue for an instance admin", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent], skills: [skill, reactSkill] })
    const view = renderApp("/agents")

    expect(
      await screen.findByRole("heading", { name: "Агенты", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByText("Каталог · только администраторы")).toBeInTheDocument()
    expect(await screen.findByText("Java dev")).toBeInTheDocument()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(1)
    expect(screen.getByRole("tab", { name: "Скиллы" })).toBeInTheDocument()
    expect(document.title).toBe("Агенты — Intentra")

    const lists = recorded.filter(
      (entry) =>
        entry.method === "GET" &&
        (entry.path === "/api/admin/agents" || entry.path === "/api/admin/skills"),
    )
    expect(lists.length).toBeGreaterThanOrEqual(2)
    for (const list of lists) {
      expect(list.query.get("limit")).toBe("50")
    }
    view.unmount()
  })

  it("shows the agent badges and stages in the catalogue row", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi({ agents: [agent, fallbackAgent], skills: [skill] })
    renderWithProviders(<AgentsPage />)

    const fallbackRow = await rowGroup("Fallback")
    expect(within(fallbackRow).getAllByText("Fallback")).toHaveLength(2)
    expect(within(fallbackRow).getByText("Встроенный")).toBeInTheDocument()
    const agentRow = await rowGroup("Java dev")
    expect(within(agentRow).getByText("Сборка")).toBeInTheDocument()
  })

  it("shows the available agent fields and the direct edit action", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi({ agents: [agent], skills: [skill] })
    renderWithProviders(<AgentsPage />)

    const row = await rowGroup("Java dev")
    expect(within(row).getByText("Implementer")).toBeInTheDocument()
    expect(within(row).getByText("Java service developer")).toBeInTheDocument()
    expect(within(row).getByText("Spring Boot")).toBeInTheDocument()
    expect(within(row).getByText("3 запуска")).toBeInTheDocument()
    expect(within(row).getByRole("button", { name: "Изменить" })).toBeInTheDocument()
    expect(within(row).getByRole("switch")).toBeInTheDocument()
    expect(row.querySelector("time")).not.toBeNull()
  })

  it("opens the agent row detail and hides it again", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi({ agents: [agent], skills: [skill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const group = await rowGroup("Java dev")
    expect(within(group).queryByText("java-dev")).toBeNull()
    await expandRow(user, group)

    expect(within(group).getByText("java-dev")).toBeInTheDocument()
    expect(within(group).getByText("Java service developer")).toBeInTheDocument()
    expect(within(group).getByText("Write Java services")).toBeInTheDocument()
    const detail = group.querySelector(".p-row-detail") as HTMLElement
    expect(within(detail).getByText("Сборка")).toBeInTheDocument()
    expect(within(detail).getByText("spring-boot")).toBeInTheDocument()
    expect(within(group).getByRole("button", { name: "Изменить" })).toBeInTheDocument()
    expect(within(group).getByRole("button", { name: "Удалить" })).toBeInTheDocument()

    await user.click(within(group).getByRole("button", { name: "Скрыть детали" }))
    expect(within(group).queryByText("java-dev")).toBeNull()
  })

  it("shows the forbidden state and makes no admin request for a non-admin", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(meContext.user),
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    })
    renderApp("/agents")

    expect(
      await screen.findByRole("heading", { name: "Агенты", level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByText("Каталог · только администраторы")).toBeInTheDocument()
    expect(screen.getByText("Нужны права администратора интентра.")).toBeInTheDocument()
    expect(
      screen.getByText("Каталог агентов и скиллов доступен только администраторам интентра."),
    ).toBeInTheDocument()
    expect(requestsTo(fetchMock, "/api/admin/agents")).toHaveLength(0)
    expect(requestsTo(fetchMock, "/api/admin/skills")).toHaveLength(0)
  })

  it("shows the empty states of both catalogue tabs for an admin", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi({ agents: [], skills: [] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    expect(await screen.findByText("Агентов пока нет")).toBeInTheDocument()
    expect(screen.getByText("Создайте первого агента каталога.")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Добавить агента" }).length).toBeGreaterThanOrEqual(2)

    await user.click(screen.getByRole("tab", { name: "Скиллы" }))
    expect(await screen.findByText("Скиллов пока нет")).toBeInTheDocument()
    expect(screen.getByText("Создайте первый скилл каталога.")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Создать скилл" }).length).toBeGreaterThanOrEqual(2)
  })

  it("creates an agent and lists it", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ skills: [skill, reactSkill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const sheet = await openAgentForm(user)
    await user.type(within(sheet).getByLabelText("Slug"), "java-dev")
    await user.type(within(sheet).getByLabelText("Название"), "Java dev")
    await user.type(within(sheet).getByLabelText("Роль"), "Implementer")
    await user.type(within(sheet).getByLabelText("Описание"), "Java service developer")
    await user.type(within(sheet).getByLabelText("Цель"), "Write Java services")
    await user.click(within(sheet).getByRole("checkbox", { name: "Сборка" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "Java" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "Spring Boot" }))
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    const posts = requests(recorded, "POST", "/api/admin/agents")
    expect(posts).toHaveLength(1)
    expect(posts[0]?.body).toEqual({
      slug: "java-dev",
      title: "Java dev",
      role: "Implementer",
      description: "Java service developer",
      goal: "Write Java services",
      stages: ["build"],
      stacks: ["java"],
      skillSlugs: ["spring-boot"],
      enabled: true,
    })
    expect(await screen.findByText("Java dev")).toBeInTheDocument()
  })

  it("edits an agent and adds or detaches skills", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent], skills: [skill, reactSkill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const group = await rowGroup("Java dev")
    await expandRow(user, group)
    await user.click(within(group).getByRole("button", { name: "Изменить" }))
    const sheet = await screen.findByRole("dialog", { name: "Агент Java dev" })
    const title = within(sheet).getByLabelText("Название")
    await user.clear(title)
    await user.type(title, "Java developer")
    const role = within(sheet).getByLabelText("Роль")
    await user.clear(role)
    await user.type(role, "Planner")
    await user.click(within(sheet).getByRole("checkbox", { name: "Ревью" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "Spring Boot" }))
    await user.click(within(sheet).getByRole("checkbox", { name: "React 19" }))
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    const patches = requests(recorded, "PATCH", `/api/admin/agents/${agentId}`)
    expect(patches).toHaveLength(1)
    expect(patches[0]?.body).toEqual({
      title: "Java developer",
      role: "Planner",
      description: "Java service developer",
      goal: "Write Java services",
      stages: ["build", "review"],
      stacks: ["java"],
      enabled: true,
      skillSlugs: ["react-19"],
    })
    expect(requests(recorded, "DELETE", `/api/admin/agents/${agentId}/skills/spring-boot`)).toHaveLength(1)
    expect(requests(recorded, "DELETE", `/api/admin/agents/${agentId}/skills/react-19`)).toHaveLength(0)
    expect(await screen.findByText("Java developer")).toBeInTheDocument()
  })

  it("keeps bindings outside the loaded skills page when editing an agent", async () => {
    await i18n.changeLanguage("ru")
    const pagedAgent = { ...agent, skillSlugs: ["spring-boot", "java-advanced"] }
    const { fetchMock, recorded } = installAdminApi({
      agents: [pagedAgent],
      skills: [skill, reactSkill],
      skillsNextCursor: "next",
    })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const group = await rowGroup("Java dev")
    await expandRow(user, group)
    await user.click(within(group).getByRole("button", { name: "Изменить" }))
    const sheet = await screen.findByRole("dialog", { name: "Агент Java dev" })
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    const patches = requests(recorded, "PATCH", `/api/admin/agents/${agentId}`)
    expect(patches).toHaveLength(1)
    expect(patches[0]?.body).toMatchObject({ skillSlugs: [] })
    expect(fetchMock.mock.calls.filter(([request]) => request.method === "DELETE")).toHaveLength(0)
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Агент Java dev" })).toBeNull()
    })
  })

  it("deletes an agent after confirmation and keeps the fallback protected", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent, fallbackAgent], skills: [skill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const fallbackRow = await rowGroup("Fallback")
    expect(within(fallbackRow).getByRole("switch")).toBeDisabled()
    await expandRow(user, fallbackRow)
    expect(within(fallbackRow).getByRole("button", { name: "Удалить" })).toBeDisabled()

    const row = await rowGroup("Java dev")
    await expandRow(user, row)
    await user.click(within(row).getByRole("button", { name: "Удалить" }))
    const dialog = await screen.findByRole("dialog", { name: "Удалить агента?" })
    await user.click(within(dialog).getByRole("button", { name: "Удалить" }))

    expect(requests(recorded, "DELETE", `/api/admin/agents/${agentId}`)).toHaveLength(1)
    await waitFor(() => {
      expect(screen.queryByText("Java dev")).toBeNull()
    })
    expect(screen.getByText("fallback")).toBeInTheDocument()
  })

  it("toggles an agent optimistically and rolls back on failure", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(adminUser),
      "GET /api/me/context": () => jsonResponse(adminMeContext),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "GET /api/admin/agents": () => jsonResponse({ items: [agent], nextCursor: null }),
      "GET /api/admin/skills": () => jsonResponse({ items: [skill], nextCursor: null }),
      [`PATCH /api/admin/agents/${agentId}`]: () =>
        new Promise<Response>((resolve) => {
          setTimeout(() => {
            resolve(
              jsonResponse({ code: "CONFLICT", message: "The fallback agent cannot be changed" }, 409),
            )
          }, 50)
        }),
    })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const row = await rowGroup("Java dev")
    const control = within(row).getByRole("switch")
    expect(control).toBeChecked()
    await user.click(control)
    await waitFor(() => {
      expect(control).not.toBeChecked()
    })
    await waitFor(() => {
      expect(control).toBeChecked()
    })
    expect(
      await screen.findByText("Данные уже существуют или конфликтуют с текущим состоянием."),
    ).toBeInTheDocument()
  })

  it("sends enabled=false when an agent is switched off", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent], skills: [skill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const row = await rowGroup("Java dev")
    await user.click(within(row).getByRole("switch"))

    const patches = requests(recorded, "PATCH", `/api/admin/agents/${agentId}`)
    expect(patches).toHaveLength(1)
    expect(patches[0]?.body).toEqual({ enabled: false })
    await waitFor(async () => {
      const current = await rowGroup("Java dev")
      expect(within(current).getByRole("switch")).not.toBeChecked()
    })
  })

  it("creates a skill and lists it", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent], skills: [skill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    await openSkillsTab(user)
    await user.click(await screen.findByRole("button", { name: "Создать скилл" }))
    const sheet = await screen.findByRole("dialog", { name: "Новый скилл" })
    await user.type(within(sheet).getByLabelText("Slug"), "react-19")
    await user.type(within(sheet).getByLabelText("Название"), "React 19")
    await user.type(within(sheet).getByLabelText("Описание"), "React rules")
    await user.type(within(sheet).getByLabelText("Тело"), "Use hooks.")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    const posts = requests(recorded, "POST", "/api/admin/skills")
    expect(posts).toHaveLength(1)
    expect(posts[0]?.body).toEqual({
      slug: "react-19",
      title: "React 19",
      description: "React rules",
      body: "Use hooks.",
      sourceUrl: null,
    })
    expect(await screen.findByText("React 19")).toBeInTheDocument()
  })

  it("shows the skill source and refreshes the body from it", async () => {
    await i18n.changeLanguage("ru")
    const sourcedSkill = {
      ...skill,
      sourceUrl: "https://example.com/SKILL.md",
      sourceUpdatedAt: null,
    }
    const { fetchMock } = installAdminApi({ agents: [agent], skills: [sourcedSkill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    await openSkillsTab(user)
    const row = await rowGroup("Spring Boot")
    await expandRow(user, row)
    expect(within(row).getByRole("link", { name: "https://example.com/SKILL.md" })).toHaveAttribute(
      "href",
      "https://example.com/SKILL.md",
    )
    const detail = row.querySelector(".p-row-detail") as HTMLElement
    expect(within(detail).getAllByText("—").length).toBeGreaterThanOrEqual(1)

    await user.click(within(row).getByRole("button", { name: "Обновить из источника" }))

    await waitFor(() => {
      expect(requestsTo(fetchMock, `/api/admin/skills/${skillId}/refresh-source`)).toHaveLength(1)
    })
    expect(await within(row).findByText("Use beans from the source.")).toBeInTheDocument()
  })

  it("deletes a skill after confirmation", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent], skills: [skill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    await openSkillsTab(user)
    const row = await rowGroup("Spring Boot")
    await expandRow(user, row)
    await user.click(within(row).getByRole("button", { name: "Удалить" }))
    const dialog = await screen.findByRole("dialog", { name: "Удалить скилл?" })
    await user.click(within(dialog).getByRole("button", { name: "Удалить" }))

    expect(requests(recorded, "DELETE", `/api/admin/skills/${skillId}`)).toHaveLength(1)
    await waitFor(() => {
      expect(screen.queryByText("Spring Boot")).toBeNull()
    })
  })

  it("edits a skill and sends the contract body", async () => {
    await i18n.changeLanguage("ru")
    const { recorded } = installAdminApi({ agents: [agent], skills: [skill] })
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    await openSkillsTab(user)
    const row = await rowGroup("Spring Boot")
    await expandRow(user, row)
    const detail = row.querySelector(".p-row-detail") as HTMLElement
    expect(within(detail).getByText("spring-boot")).toBeInTheDocument()
    expect(within(detail).getByText("Spring rules")).toBeInTheDocument()
    expect(within(detail).getByText("Use beans.")).toBeInTheDocument()
    await user.click(within(row).getByRole("button", { name: "Изменить" }))
    const sheet = await screen.findByRole("dialog", { name: "Скилл Spring Boot" })
    const title = within(sheet).getByLabelText("Название")
    await user.clear(title)
    await user.type(title, "Spring Boot rules")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    const patches = requests(recorded, "PATCH", `/api/admin/skills/${skillId}`)
    expect(patches).toHaveLength(1)
    expect(patches[0]?.body).toEqual({
      title: "Spring Boot rules",
      description: "Spring rules",
      body: "Use beans.",
      sourceUrl: null,
    })
    expect(await screen.findByText("Spring Boot rules")).toBeInTheDocument()
  })

  it("shows the API error inside the agent form when the create fails", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi(
      { skills: [skill] },
      {
        "POST /api/admin/agents": () =>
          jsonResponse({ code: "CONFLICT", message: "The slug is taken" }, 409),
      },
    )
    renderWithProviders(<AgentsPage />)
    const user = userEvent.setup()

    const sheet = await openAgentForm(user)
    await user.type(within(sheet).getByLabelText("Slug"), "java-dev")
    await user.type(within(sheet).getByLabelText("Название"), "Java dev")
    await user.type(within(sheet).getByLabelText("Роль"), "Implementer")
    await user.type(within(sheet).getByLabelText("Цель"), "Write Java services")
    await user.click(within(sheet).getByRole("button", { name: "Сохранить" }))

    expect(
      await within(sheet).findByText("Данные уже существуют или конфликтуют с текущим состоянием."),
    ).toBeInTheDocument()
    expect(screen.getByRole("dialog", { name: "Новый агент" })).toBeInTheDocument()
  })

  it("shows the API error message when the list fails", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(adminUser),
      "GET /api/me/context": () => jsonResponse(adminMeContext),
      "GET /api/notifications": () =>
        jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
      "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
      "GET /api/admin/agents": () =>
        jsonResponse({ code: "FORBIDDEN", message: "Forbidden" }, 403),
      "GET /api/admin/skills": () => jsonResponse({ items: [skill], nextCursor: null }),
    })
    renderWithProviders(<AgentsPage />)

    expect(await screen.findByText("Недостаточно прав для этого действия.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument()
  })

  it("shows the first-50 hint when the catalogue is paged", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi({ agents: [agent], skills: [skill], nextCursor: "next" })
    renderWithProviders(<AgentsPage />)

    expect(
      await screen.findByText("Показаны первые 50. Обновите, чтобы увидеть новые записи."),
    ).toBeInTheDocument()
  })

  it("shows the first-50 hint when the skills catalogue is paged", async () => {
    await i18n.changeLanguage("ru")
    installAdminApi({ agents: [agent], skills: [skill], skillsNextCursor: "next" })
    renderWithProviders(<AgentsPage />)

    expect(
      await screen.findByText("Показаны первые 50. Обновите, чтобы увидеть новые записи."),
    ).toBeInTheDocument()
  })
})
