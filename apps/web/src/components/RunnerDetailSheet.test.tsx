import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import type { RunnerDetail } from "@intentra/contracts"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { intentId, meContext, runner, runnerDetail, runnerId, user } from "../test/fixtures"
import { renderWithRouter } from "../test/render"
import { RunnerDetailSheet } from "./RunnerDetailSheet"

const routes = (detail: RunnerDetail) => ({
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  [`GET /api/runners/${runnerId}`]: () => jsonResponse(detail),
})

const detailWith = (overrides: Partial<RunnerDetail>, runnerOverrides = {}): RunnerDetail => ({
  ...runnerDetail,
  ...overrides,
  runner: { ...(overrides.runner ?? runnerDetail.runner), ...runnerOverrides },
})

const renderSheet = () =>
  renderWithRouter(
    <RunnerDetailSheet
      runnerId={runnerId}
      onClose={() => {
        return undefined
      }}
    />,
  )

describe("RunnerDetailSheet", () => {
  it("shows the owner and the reported telemetry in the detail", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes(
        detailWith({ ownerName: "Marina" }, {
          cpuLoadPercent: 42,
          memoryUsedBytes: 8589934592,
          memoryTotalBytes: 17179869184,
        }),
      ),
    )
    renderSheet()

    expect(await screen.findByText("Владелец")).toBeInTheDocument()
    expect(screen.getByText("Marina")).toBeInTheDocument()
    expect(screen.getByText("42%")).toBeInTheDocument()
    expect(screen.getByText("8.0 / 16.0 ГБ")).toBeInTheDocument()
    const maxParallelRow = screen.getByText("Макс. параллельно").closest("p")
    if (maxParallelRow === null) throw new Error("the max-parallel row is absent")
    expect(within(maxParallelRow).getByText("Пока недоступно")).toBeInTheDocument()
  })

  it("shows the adapter labels and the when-which-agent memo next to the environments", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(detailWith({}, { adapters: [{ id: "cli", label: "CLI (codex)" }] })))
    renderSheet()

    expect(await screen.findByText("Среды")).toBeInTheDocument()
    const environmentsRow = screen.getByText("Среды").closest("p")
    if (environmentsRow === null) throw new Error("the environments row is absent")
    expect(within(environmentsRow).getByText("CLI (codex)")).toBeInTheDocument()
    expect(screen.getByText("Когда какой агент")).toBeInTheDocument()
    expect(screen.getByText("codex — UI-прототипы")).toBeInTheDocument()
    expect(screen.getByText("Claude — архитектура и спеки")).toBeInTheDocument()
    expect(screen.getByText("DeepSeek — код и значение по умолчанию")).toBeInTheDocument()
  })

  it("wires the owner actions in the detail to the API", async () => {
    await i18n.changeLanguage("ru")
    let currentName = runner.name
    let revoked = false
    installApiMock({
      ...routes(detailWith({})),
      [`GET /api/runners/${runnerId}`]: () =>
        jsonResponse({
          ...runnerDetail,
          ownerName: "Ada Lovelace",
          runner: {
            ...runner,
            name: currentName,
            status: revoked ? "revoked" : "online",
            revokedAt: revoked ? new Date().toISOString() : null,
          },
        }),
      [`PATCH /api/runners/${runnerId}`]: async (request) => {
        const body = (await request.json()) as { name: string }
        expect(body).toEqual({ name: "alpha-renamed" })
        currentName = body.name
        return jsonResponse({ ...runner, name: body.name })
      },
      [`POST /api/runners/${runnerId}/rotate-token`]: () => jsonResponse({ token: "tok_rotated_123" }),
      [`DELETE /api/runners/${runnerId}`]: () => {
        revoked = true
        return new Response(null, { status: 204 })
      },
    })
    const userApi = userEvent.setup()
    renderSheet()

    await userApi.click(await screen.findByRole("button", { name: "Переименовать" }))
    const input = screen.getByRole("textbox", { name: "Имя" })
    await userApi.clear(input)
    await userApi.type(input, "alpha-renamed")
    await userApi.click(screen.getByRole("button", { name: "Сохранить" }))
    expect(await screen.findByText("Runner: alpha-renamed")).toBeInTheDocument()

    await userApi.click(screen.getByRole("button", { name: "Новый токен" }))
    expect(
      await screen.findByText("Новый токен runner’а. Значение показывается один раз."),
    ).toBeInTheDocument()
    expect(screen.getByText("tok_rotated_123")).toBeInTheDocument()

    expect(screen.getByText("Обновление")).toBeInTheDocument()
    expect(screen.getByLabelText("Пин версии")).toBeInTheDocument()
    expect(screen.getByText("Автообновление")).toBeInTheDocument()

    await userApi.click(screen.getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать раннер?" })
    await userApi.click(within(confirm).getByRole("button", { name: "Отозвать раннер" }))
    expect(await screen.findByText("Отозван")).toBeInTheDocument()
    expect(screen.getByText("Только просмотр")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Переименовать" })).toBeNull()
    })
    expect(screen.queryByRole("button", { name: "Новый токен" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Отозвать" })).toBeNull()
    expect(screen.queryByText("Обновление")).toBeNull()
    expect(screen.queryByText("Автообновление")).toBeNull()
  })

  it("hides the detail actions from a non-owner", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(detailWith({ ownerName: "Marina" }, { ownerUserId: "00000000-0000-4000-8000-000000000099" })))
    renderSheet()

    expect(await screen.findByText("Только просмотр")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Переименовать" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Новый токен" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Отозвать" })).toBeNull()
    expect(screen.queryByText("Пин версии")).toBeNull()
    expect(screen.queryByText("Обновление")).toBeNull()
    expect(screen.queryByText("Автообновление")).toBeNull()
  })

  it("keeps a revoked runner read-only for its owner", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(detailWith({}, { status: "online", revokedAt: new Date().toISOString() })))
    renderSheet()

    expect(await screen.findByText("Отозван")).toBeInTheDocument()
    expect(screen.getByText("Только просмотр")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Переименовать" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Новый токен" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Отозвать" })).toBeNull()
    expect(screen.queryByText("Пин версии")).toBeNull()
    expect(screen.queryByText("Обновление")).toBeNull()
    expect(screen.queryByText("Автообновление")).toBeNull()
  })

  it("offers no job transfer or separate disable action in the detail", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(detailWith({})))
    renderSheet()

    expect(await screen.findByRole("button", { name: "Отозвать" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /передать/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /отключить/i })).toBeNull()
  })

  it("links every active job to its intent", async () => {
    await i18n.changeLanguage("ru")
    const active = runnerDetail.activeJobs[0]
    if (active === undefined) throw new Error("the runner detail fixture has no active job")
    installApiMock(
      routes(
        detailWith({
          activeJobs: [
            active,
            {
              ...active,
              id: "00000000-0000-4000-8000-000000000777",
              intentId: "00000000-0000-4000-8000-000000000778",
              intentTitle: "Второй интент",
              stage: "tests",
            },
          ],
        }),
      ),
    )
    renderSheet()

    expect(await screen.findByText("Активные задачи")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Хранить интенты" })).toHaveAttribute(
      "href",
      `/intents/${intentId}`,
    )
    expect(screen.getByRole("link", { name: "Второй интент" })).toHaveAttribute(
      "href",
      "/intents/00000000-0000-4000-8000-000000000778",
    )
    expect(screen.getByText("Тесты")).toBeInTheDocument()
  })

  it("states the absence of active jobs", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes(detailWith({ activeJobs: [] })))
    renderSheet()

    expect(await screen.findByText("Активных задач нет")).toBeInTheDocument()
  })

  it("renders the active project names and keeps the stale bindings marked", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(
      routes(detailWith({ projectKeys: ["alpha"], staleProjectKeys: ["beta"] })),
    )
    renderSheet()

    expect(await screen.findByText("Проекты")).toBeInTheDocument()
    expect(screen.getByText("Alpha")).toBeInTheDocument()
    expect(screen.getByText("Устаревшие привязки")).toBeInTheDocument()
    expect(screen.getByText("Beta")).toBeInTheDocument()
    expect(screen.getByText("устарел")).toBeInTheDocument()
  })
})
