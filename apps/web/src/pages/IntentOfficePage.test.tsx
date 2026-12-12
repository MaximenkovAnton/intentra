import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  emptyEvidence,
  escalation,
  escalationId,
  graceUserId,
  intentDetail,
  intentId,
  intentMessageList,
  intentOverview,
  isoNow,
  meContext,
  user,
  workflowList,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const routes = (overrides: Record<string, RouteHandler> = {}) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/intents/${intentId}`]: () => jsonResponse(intentDetail),
  [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(intentMessageList),
  [`GET /api/intents/${intentId}/overview`]: () =>
    jsonResponse({ ...intentOverview, intent: intentDetail.intent, stages: [], activeJob: null, next: null }),
  "GET /api/workflows": () => jsonResponse(workflowList),
  ...overrides,
})

const viewerContext = {
  ...meContext,
  activeProject: { ...meContext.activeProject, role: "viewer" as const },
  projects: meContext.projects.map((project) =>
    project.key === "alpha" ? { ...project, role: "viewer" as const } : project,
  ),
}

const message = (overrides: Record<string, unknown>) => ({
  id: "00000000-0000-4000-8000-000000000090",
  intentId,
  role: "user",
  body: "сообщение",
  author: null,
  createdAt: "2026-01-01T00:01:00.000Z",
  ...overrides,
})

const authoredHistory = {
  items: [
    message({
      id: "00000000-0000-4000-8000-000000000093",
      body: "Сообщение Грейс",
      author: {
        userId: graceUserId,
        name: "Grace Hopper",
        avatarUrl: "https://id.example/grace.png",
      },
      createdAt: "2026-01-01T10:03:00.000Z",
    }),
    message({
      id: "00000000-0000-4000-8000-000000000092",
      body: "Моё сообщение",
      author: { userId: user.id, name: "Ada Lovelace", avatarUrl: "/avatars/ada.png" },
      createdAt: "2026-01-01T10:02:00.000Z",
    }),
    message({
      id: "00000000-0000-4000-8000-000000000091",
      role: "assistant",
      body: "Контекст собран",
      createdAt: "2026-01-01T10:01:00.000Z",
    }),
  ],
  nextCursor: null,
}

const storedMessage = message({
  id: "00000000-0000-4000-8000-000000000021",
  body: "Третье сообщение",
  author: { userId: user.id, name: "Ada Lovelace", avatarUrl: "/avatars/ada.png" },
  createdAt: "2026-01-01T00:03:00.000Z",
})

const batchId = "00000000-0000-4000-8000-000000000000:1796947200000000000:1"
const batchEscalation = { ...escalation, batchId, kind: "decision" as const }

describe("IntentOfficePage", () => {
  it("renders the standalone front office page", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}/office`)

    expect(
      await screen.findByRole("heading", { name: "Front Office", level: 1 }),
    ).toBeInTheDocument()
    const breadcrumbs = screen.getByRole("navigation", { name: "Хлебные крошки" })
    expect(within(breadcrumbs).getByRole("link", { name: "Намерения" })).toHaveAttribute(
      "href",
      "/intents",
    )
    expect(
      within(breadcrumbs).getByRole("link", { name: "Хранить интенты" }),
    ).toHaveAttribute("href", `/intents/${intentId}`)
    expect(within(breadcrumbs).getByText("Front Office")).toHaveAttribute(
      "aria-current",
      "page",
    )
    expect(screen.getByRole("link", { name: "К обзору" })).toHaveAttribute(
      "href",
      `/intents/${intentId}`,
    )
    expect(screen.queryAllByRole("tablist")).toHaveLength(0)
    expect(screen.queryAllByRole("tab")).toHaveLength(0)
  })

  it("shows the loading, error and not-found states", async () => {
    await i18n.changeLanguage("ru")
    let detailCalls = 0
    let resolveDetail: (response: Response) => void = () => undefined
    const pending = new Promise<Response>((resolve) => {
      resolveDetail = resolve
    })
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () => {
          detailCalls += 1
          return detailCalls === 1 ? pending : jsonResponse(intentDetail)
        },
      }),
    )
    const userEventApi = userEvent.setup()
    const view = renderApp(`/intents/${intentId}/office`)

    await waitFor(() => {
      expect(
        screen
          .getAllByRole("status")
          .some((element) => element.textContent === "Загрузка…"),
      ).toBe(true)
    })

    resolveDetail(jsonResponse({ code: "INTERNAL", message: "Сервер недоступен" }, 500))
    expect(await screen.findByRole("alert")).toHaveTextContent("Сервер недоступен")
    await userEventApi.click(screen.getByRole("button", { name: "Повторить" }))
    expect(
      await screen.findByRole("heading", { name: "Front Office", level: 1 }),
    ).toBeInTheDocument()
    view.unmount()

    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ code: "NOT_FOUND", message: "Not found" }, 404),
      }),
    )
    renderApp(`/intents/${intentId}/office`)
    expect(await screen.findByText("Намерение не найдено")).toBeInTheDocument()
  })

  it("shows the author of each message and marks the viewer", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/messages`]: () => jsonResponse(authoredHistory),
      }),
    )
    renderApp(`/intents/${intentId}/office`)

    const list = await screen.findByRole("list", { name: "История переписки" })
    const items = within(list).getAllByRole("listitem")
    expect(items).toHaveLength(3)
    const assistantItem = items[0]
    const viewerItem = items[1]
    const otherItem = items[2]
    if (assistantItem === undefined || viewerItem === undefined || otherItem === undefined) {
      throw new Error("the authored history must render three items")
    }

    expect(within(assistantItem).getByText("Intentra")).toBeInTheDocument()
    expect(within(assistantItem).getByText("Контекст собран")).toBeInTheDocument()
    expect(within(viewerItem).getByText("Ada Lovelace")).toBeInTheDocument()
    expect(viewerItem.querySelector('img[src="/avatars/ada.png"]')).not.toBeNull()
    expect(within(viewerItem).getByText("это я")).toBeInTheDocument()
    expect(within(otherItem).getByText("Grace Hopper")).toBeInTheDocument()
    expect(within(otherItem).queryByText("это я")).toBeNull()
    expect(otherItem.querySelector("img")).toBeNull()
    expect(within(otherItem).getByText("GH")).toBeInTheDocument()
    expect(screen.getAllByText("это я")).toHaveLength(1)
    expect(
      document.querySelector('time[datetime="2026-01-01T10:03:00.000Z"]'),
    ).not.toBeNull()
    for (const image of document.querySelectorAll("img")) {
      expect(image.getAttribute("src")?.startsWith("https://")).toBe(false)
    }
  })

  it("keeps an unknown legacy author honest", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/messages`]: () =>
          jsonResponse({ items: [message({ body: "Старое сообщение" })], nextCursor: null }),
      }),
    )
    renderApp(`/intents/${intentId}/office`)

    const list = await screen.findByRole("list", { name: "История переписки" })
    const item = within(list).getByText("Старое сообщение").closest("li")
    expect(item).not.toBeNull()
    if (item === null) throw new Error("the legacy message must render an item")
    expect(within(item).getByText("Автор не указан")).toBeInTheDocument()
    expect(item.textContent).not.toContain("Ada Lovelace")
    expect(item.textContent).not.toContain("Grace Hopper")
    expect(within(item).queryByText("это я")).toBeNull()
  })

  it("renders the intent participants", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes())
    renderApp(`/intents/${intentId}/office`)

    const participants = await screen.findByRole("region", { name: "Участники" })
    expect(within(participants).getByText("Владелец")).toBeInTheDocument()
    expect(within(participants).getByText("Ada Lovelace")).toBeInTheDocument()
    expect(within(participants).getByText("Grace Hopper")).toBeInTheDocument()
    expect(screen.queryByText("Наблюдатели")).toBeNull()
    expect(screen.queryByText("Создатель намерения")).toBeNull()
  })

  it("answers an escalation with a custom variant", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    let deliverAnswer: (response: Response) => void = () => undefined
    const answerDelivered = new Promise<Response>((resolve) => {
      deliverAnswer = resolve
    })
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, openEscalations: [batchEscalation] }),
        [`POST /api/intents/${intentId}/answers`]: async (request: Request) => {
          bodies.push(await request.json())
          return answerDelivered
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("radio", { name: "Свой вариант" }))
    await userEventApi.type(
      screen.getByRole("textbox", { name: "Свой вариант" }),
      "SQLite с WAL",
    )
    await userEventApi.click(screen.getByRole("button", { name: "Ответить" }))

    await waitFor(() => {
      expect(bodies).toEqual([
        { batchId, answers: [{ escalationId, customAnswer: "SQLite с WAL" }] },
      ])
    })
    deliverAnswer(
      jsonResponse({
        batchId,
        answers: [
          {
            escalation: { ...batchEscalation, status: "answered", answerOption: "custom" },
            decision: { ...emptyEvidence.decisions[0], answer: "SQLite с WAL" },
          },
        ],
      }),
    )
    expect(await screen.findByText("Ответ отправлен")).toBeInTheDocument()
    expect(screen.getByRole("article", { name: escalation.question })).toHaveTextContent(
      "Ответ отправлен",
    )
  })

  it("answers a one-question batch through the batch route", async () => {
    await i18n.changeLanguage("ru")
    const paths: string[] = []
    const bodies: unknown[] = []
    let legacyCalls = 0
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, openEscalations: [batchEscalation] }),
        [`POST /api/intents/${intentId}/answers`]: async (request: Request) => {
          paths.push(new URL(request.url, "http://localhost").pathname)
          bodies.push(await request.json())
          return jsonResponse({
            batchId,
            answers: [
              {
                escalation: {
                  ...batchEscalation,
                  status: "answered",
                  answerOption: "sqlite",
                },
                decision: { ...emptyEvidence.decisions[0], answer: "SQLite" },
              },
            ],
          })
        },
        [`POST /api/intents/${intentId}/answer`]: () => {
          legacyCalls += 1
          return jsonResponse({ code: "INTERNAL", message: "legacy route" }, 500)
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("radio", { name: "SQLite" }))
    await userEventApi.click(screen.getByRole("button", { name: "Ответить" }))

    await waitFor(() => {
      expect(paths).toEqual([`/api/intents/${intentId}/answers`])
    })
    const body = bodies[0] as
      | { batchId?: string; answers?: { escalationId: string; optionId?: string }[] }
      | undefined
    expect(body?.batchId).toBe(batchId)
    expect(body?.answers).toHaveLength(1)
    expect(body?.answers?.[0]).toEqual({ escalationId, optionId: "sqlite" })
    expect(body?.answers?.[0]?.optionId).not.toBe(
      escalation.recommendation ?? escalation.defaultOption,
    )
    expect(legacyCalls).toBe(0)
    expect(await screen.findByText("Ответ отправлен")).toBeInTheDocument()
  })

  it("requires text for the custom variant", async () => {
    await i18n.changeLanguage("ru")
    let answerCalls = 0
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/answers`]: () => {
          answerCalls += 1
          return jsonResponse({}, 500)
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("radio", { name: "Свой вариант" }))
    await userEventApi.type(screen.getByRole("textbox", { name: "Свой вариант" }), "   ")
    await userEventApi.click(screen.getByRole("button", { name: "Ответить" }))

    expect(await screen.findByText("Введите свой вариант.")).toBeInTheDocument()
    expect(answerCalls).toBe(0)
  })

  it("loads the stored history oldest-first and sends a message", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/messages`]: async (request: Request) => {
          bodies.push(await request.json())
          return jsonResponse(storedMessage)
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    const list = await screen.findByRole("list", { name: "История переписки" })
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(2))
    const items = within(list).getAllByRole("listitem")
    expect(items[0]).toHaveTextContent("первое сообщение")
    expect(items[1]).toHaveTextContent("второе сообщение")

    const composer = screen.getByRole("textbox", { name: "Сообщение" })
    expect(composer).toHaveAttribute("maxlength", "20000")
    expect(screen.getByText("0 / 20000")).toBeInTheDocument()
    await userEventApi.type(composer, "  Третье сообщение  ")
    expect(screen.getByText("20 / 20000")).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Отправить" }))

    await waitFor(() => {
      expect(bodies).toEqual([{ body: "Третье сообщение" }])
    })
    expect(await within(list).findByText("Третье сообщение")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText("0 / 20000")).toBeInTheDocument()
    })
  })

  it("keeps a failed message with retry and the typed text", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/messages`]: async (request: Request) => {
          bodies.push(await request.json())
          return bodies.length === 1
            ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
            : jsonResponse(storedMessage)
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    const list = await screen.findByRole("list", { name: "История переписки" })
    await userEventApi.type(screen.getByRole("textbox", { name: "Сообщение" }), "Третье сообщение")
    await userEventApi.click(screen.getByRole("button", { name: "Отправить" }))

    expect(await within(list).findByText("не отправлено")).toBeInTheDocument()
    expect(within(list).getByText("Третье сообщение")).toBeInTheDocument()

    await userEventApi.click(within(list).getByRole("button", { name: "Повторить" }))
    await waitFor(() => {
      expect(within(list).queryByText("не отправлено")).toBeNull()
    })
    expect(bodies).toEqual([{ body: "Третье сообщение" }, { body: "Третье сообщение" }])
  })

  it("loads earlier messages, recovers from a failure and shows the end", async () => {
    await i18n.changeLanguage("ru")
    let earlierCalls = 0
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}/messages`]: (request: Request) => {
          const url = new URL(request.url, "http://localhost")
          if (url.searchParams.get("cursor") === null) {
            return jsonResponse({
              items: [
                message({
                  id: "00000000-0000-4000-8000-000000000082",
                  body: "второе сообщение",
                  createdAt: "2026-01-01T00:02:00.000Z",
                }),
              ],
              nextCursor: "cursor-1",
            })
          }
          earlierCalls += 1
          if (earlierCalls === 1) {
            return jsonResponse({ code: "INTERNAL", message: "Сервер недоступен" }, 500)
          }
          return jsonResponse({
            items: [
              message({
                id: "00000000-0000-4000-8000-000000000081",
                body: "самое первое сообщение",
                createdAt: "2026-01-01T00:01:00.000Z",
              }),
            ],
            nextCursor: null,
          })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(
      await screen.findByRole("button", { name: "Показать более ранние" }),
    )
    expect(await screen.findByText("Сервер недоступен")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Показать более ранние" })).toBeInTheDocument()
    await userEventApi.click(screen.getByRole("button", { name: "Повторить" }))

    expect(await screen.findByText("самое первое сообщение")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Показать более ранние" })).toBeNull()
    })
    expect(screen.getByText("Это всё")).toBeInTheDocument()
  })

  it("keeps a viewer read-only", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...routes(),
      "GET /api/me/context": () => jsonResponse(viewerContext),
    })
    renderApp(`/intents/${intentId}/office`)

    expect(await screen.findByText("Ваша роль — только чтение.")).toBeInTheDocument()
    expect(
      await screen.findByRole("list", { name: "История переписки" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Отправить" })).toBeNull()
    expect(screen.queryByRole("radio", { name: "Свой вариант" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Ответить" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Отбросить" })).toBeNull()
  })

  it("shows start and drop for a draft with no stage", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({ ...intentDetail, intent: { ...intentDetail.intent, status: "draft" } }),
      }),
    )
    renderApp(`/intents/${intentId}/office`)

    expect(await screen.findByRole("button", { name: "Начать" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Отбросить" })).toBeInTheDocument()
  })

  it("starts the work from the office page", async () => {
    await i18n.changeLanguage("ru")
    let startCalls = 0
    let started = false
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/start`]: () => {
          startCalls += 1
          started = true
          return jsonResponse(intentDetail.intent)
        },
        [`GET /api/intents/${intentId}/overview`]: () =>
          jsonResponse({
            ...intentOverview,
            intent: intentDetail.intent,
            stages: started
              ? [
                  {
                    id: "00000000-0000-4000-8000-000000000008",
                    intentId,
                    kind: "intake",
                    status: "running",
                    attempt: 1,
                    startedAt: isoNow,
                    finishedAt: null,
                    error: null,
                  },
                ]
              : [],
            activeJob: null,
            next: null,
          }),
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("button", { name: "Начать" }))
    await waitFor(() => expect(startCalls).toBe(1))
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
    })
    expect(startCalls).toBe(1)
  })

  it("does not offer start again after a successful start when the overview is stale", async () => {
    await i18n.changeLanguage("ru")
    let startCalls = 0
    let started = false
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/start`]: () => {
          startCalls += 1
          started = true
          return jsonResponse(intentDetail.intent)
        },
        [`GET /api/intents/${intentId}/overview`]: () =>
          started
            ? jsonResponse({ code: "INTERNAL", message: "Сервер недоступен" }, 500)
            : jsonResponse({
                ...intentOverview,
                intent: intentDetail.intent,
                stages: [],
                activeJob: null,
                next: null,
              }),
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("button", { name: "Начать" }))
    await waitFor(() => expect(startCalls).toBe(1))
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
    expect(startCalls).toBe(1)
  })

  it("drops the intent with a recorded reason", async () => {
    await i18n.changeLanguage("ru")
    const bodies: unknown[] = []
    let dropped = false
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({
            ...intentDetail,
            intent: {
              ...intentDetail.intent,
              status: dropped ? "dropped" : "clarifying",
            },
          }),
        [`POST /api/intents/${intentId}/drop`]: async (request: Request) => {
          bodies.push(await request.json())
          dropped = true
          return jsonResponse({ ...intentDetail.intent, status: "dropped" })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("button", { name: "Отбросить" }))
    const dialog = await screen.findByRole("dialog")
    await userEventApi.type(
      within(dialog).getByRole("textbox", { name: "Причина" }),
      "Не нужно",
    )
    await userEventApi.click(within(dialog).getByRole("button", { name: "Отбросить" }))

    await waitFor(() => expect(bodies).toEqual([{ reason: "Не нужно" }]))
    expect(await screen.findByText("Отброшен")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
  })

  it("hides start while a stage or job is active", async () => {
    await i18n.changeLanguage("ru")
    const stageRoute = (overrides: Record<string, unknown>) =>
      routes({
        [`GET /api/intents/${intentId}/overview`]: () =>
          jsonResponse({
            ...intentOverview,
            intent: intentDetail.intent,
            stages: [],
            activeJob: null,
            next: null,
            ...overrides,
          }),
      })
    installApiMock(
      stageRoute({
        stages: [
          {
            id: "00000000-0000-4000-8000-000000000008",
            intentId,
            kind: "intake",
            status: "running",
            attempt: 1,
            startedAt: isoNow,
            finishedAt: null,
            error: null,
          },
        ],
      }),
    )
    const first = renderApp(`/intents/${intentId}/office`)
    await screen.findByRole("heading", { name: "Front Office", level: 1 })
    expect(await screen.findByRole("button", { name: "Отбросить" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
    first.unmount()

    installApiMock(stageRoute({ activeJob: intentOverview.activeJob }))
    renderApp(`/intents/${intentId}/office`)
    await screen.findByRole("heading", { name: "Front Office", level: 1 })
    expect(await screen.findByRole("button", { name: "Отбросить" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull()
  })

  it("shows the chosen workflow and the pending hint", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({
            ...intentDetail,
            intent: { ...intentDetail.intent, workflowId: "research" },
          }),
      }),
    )
    const first = renderApp(`/intents/${intentId}/office`)
    expect(await screen.findByText("Пайплайн: Исследование")).toBeInTheDocument()
    first.unmount()

    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({
            ...intentDetail,
            intent: { ...intentDetail.intent, workflowId: null },
          }),
      }),
    )
    renderApp(`/intents/${intentId}/office`)
    expect(
      await screen.findByText("Пайплайн выбирается при отправке карточки."),
    ).toBeInTheDocument()
  })

  it("shows the catalog title for a workflow without an i18n key", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes({
        [`GET /api/intents/${intentId}`]: () =>
          jsonResponse({
            ...intentDetail,
            intent: { ...intentDetail.intent, workflowId: "custom" },
          }),
        "GET /api/workflows": () =>
          jsonResponse({
            items: [
              ...workflowList.items,
              {
                id: "custom",
                title: "Custom flow",
                scope: "intent" as const,
                stages: [{ id: "intake", kind: "intake" as const, title: "Intake" }],
              },
            ],
          }),
      }),
    )
    renderApp(`/intents/${intentId}/office`)

    expect(await screen.findByText("Пайплайн: Custom flow")).toBeInTheDocument()
  })

  it("requires a drop reason", async () => {
    await i18n.changeLanguage("ru")
    let dropCalls = 0
    installApiMock(
      routes({
        [`POST /api/intents/${intentId}/drop`]: () => {
          dropCalls += 1
          return jsonResponse({ ...intentDetail.intent, status: "dropped" })
        },
      }),
    )
    const userEventApi = userEvent.setup()
    renderApp(`/intents/${intentId}/office`)

    await userEventApi.click(await screen.findByRole("button", { name: "Отбросить" }))
    const dialog = await screen.findByRole("dialog")
    await userEventApi.type(
      within(dialog).getByRole("textbox", { name: "Причина" }),
      "   ",
    )
    await userEventApi.click(within(dialog).getByRole("button", { name: "Отбросить" }))

    expect(await screen.findByText("Опишите причину.")).toBeInTheDocument()
    expect(dropCalls).toBe(0)
  })
})
