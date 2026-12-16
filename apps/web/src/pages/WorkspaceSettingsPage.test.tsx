import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { formatDateTime } from "../i18n/format"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import type { RouteHandler } from "../test/apiMock"
import {
  graceUserId,
  isoNow,
  meContext,
  member,
  platformWorkspace,
  project,
  user,
  workView,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const workspaceId = "00000000-0000-4000-8000-0000000000aa"

const workspaceDetail = {
  id: workspaceId,
  key: "platform",
  name: "Платформа",
  reservedInteractiveShare: 25,
  createdAt: isoNow,
  role: "owner",
  counts: { projects: 2, members: 2 },
}

const graceMember = {
  userId: graceUserId,
  email: "grace@example.com",
  name: "Grace Hopper",
  role: "viewer",
  createdAt: isoNow,
}

const pendingInvitation = {
  id: "00000000-0000-4000-8000-000000000050",
  email: "bob@example.com",
  role: "editor",
  status: "pending",
  createdAt: isoNow,
  expiresAt: "2026-01-08T00:00:00.000Z",
  acceptedAt: null,
}

const acceptedInvitation = {
  id: "00000000-0000-4000-8000-000000000051",
  email: null,
  role: "viewer",
  status: "accepted",
  createdAt: isoNow,
  expiresAt: "2026-01-02T00:00:00.000Z",
  acceptedAt: isoNow,
}

const alphaProject = { ...project, workspaceId, workspaceKey: "platform" }
const betaProject = {
  ...project,
  id: "00000000-0000-4000-8000-000000000012",
  key: "beta",
  name: "Beta",
  workspaceId,
  workspaceKey: "platform",
}
const foreignProject = {
  ...project,
  id: "00000000-0000-4000-8000-000000000013",
  key: "gamma",
  name: "Gamma",
  workspaceId: "00000000-0000-4000-8000-0000000000bb",
  workspaceKey: "design",
}

const workRoutes = {
  "GET /api/workspaces/platform/work": () => jsonResponse(workView),
  "GET /api/notifications": () =>
    jsonResponse({ items: [], nextCursor: null, unreadCount: 0 }),
  "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
}

const ownerRoutes = (overrides: Record<string, RouteHandler> = {}) => ({
  ...workRoutes,
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/workspaces/platform": () => jsonResponse(workspaceDetail),
  "GET /api/workspaces/platform/members": () =>
    jsonResponse({ items: [member("owner"), graceMember], nextCursor: null }),
  "GET /api/workspaces/platform/invitations": () =>
    jsonResponse({ items: [pendingInvitation, acceptedInvitation] }),
  "GET /api/projects": () =>
    jsonResponse({ items: [alphaProject, betaProject, foreignProject], nextCursor: null }),
  ...overrides,
})

const callsTo = (
  fetchMock: ReturnType<typeof installApiMock>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

describe("WorkspaceSettingsPage", () => {
  it("renders the workspace header, settings, members, invitations and projects", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(ownerRoutes())
    renderApp("/workspace")

    expect(
      await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа»" }),
    ).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(within(main).getByText("Пространство")).toBeInTheDocument()
    expect(within(main).getByText("Ключ: platform · Ваша роль: Владелец")).toBeInTheDocument()
    expect(
      within(main).getByRole("button", { name: "Пригласить участника" }),
    ).toBeInTheDocument()
    expect(screen.queryByText("Пространство доступно только для чтения.")).not.toBeInTheDocument()

    expect(
      await screen.findByRole("button", { name: "Название пространства" }),
    ).toHaveTextContent("Платформа")
    expect(screen.getByRole("button", { name: "Ключ пространства" })).toHaveTextContent("platform")
    expect(
      screen.getByRole("button", { name: "Резерв под интерактивные задачи, %" }),
    ).toHaveTextContent("25")

    expect(await within(main).findByText("Grace Hopper")).toBeInTheDocument()
    expect(within(main).getByText("ada@example.com")).toBeInTheDocument()
    expect(within(main).getByText("bob@example.com")).toBeInTheDocument()
    expect(within(main).getByText("Ожидает")).toBeInTheDocument()
    expect(within(main).getByText("Принято")).toBeInTheDocument()
    expect(within(main).getByText("Ссылка")).toBeInTheDocument()
    expect(
      within(main).getByText(formatDateTime(pendingInvitation.expiresAt, "ru")),
    ).toBeInTheDocument()
    expect(within(main).getByRole("link", { name: "Alpha" })).toHaveAttribute(
      "href",
      "/projects/alpha",
    )
    expect(within(main).getByRole("link", { name: "Beta" })).toBeInTheDocument()
    expect(within(main).queryByText("Gamma")).not.toBeInTheDocument()
    expect(callsTo(fetchMock, "GET", "/api/workspaces/platform/invitations")).toHaveLength(1)
  })

  it("renders a read-only summary for a viewer without mutation controls", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(
      ownerRoutes({
        "GET /api/me/context": () =>
          jsonResponse({
            ...meContext,
            activeWorkspace: { ...platformWorkspace, role: "viewer" },
          }),
        "GET /api/workspaces/platform": () =>
          jsonResponse({ ...workspaceDetail, role: "viewer" }),
      }),
    )
    renderApp("/workspace")

    expect(
      await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа»" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Пространство доступно только для чтения.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Пригласить участника" })).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Название пространства" }),
    ).not.toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(await within(main).findByText("Grace Hopper")).toBeInTheDocument()
    expect(
      within(main).queryByRole("group", { name: "Роль участника Grace Hopper" }),
    ).not.toBeInTheDocument()
    expect(within(main).queryByRole("button", { name: "Удалить" })).not.toBeInTheDocument()
    expect(
      within(main).getByRole("button", { name: "Покинуть пространство" }),
    ).toBeInTheDocument()
    expect(
      within(main).queryByRole("button", { name: "Удалить пространство" }),
    ).not.toBeInTheDocument()
    expect(callsTo(fetchMock, "GET", "/api/workspaces/platform/invitations")).toHaveLength(0)
  })

  it("saves the workspace name through the inline editor", async () => {
    await i18n.changeLanguage("ru")
    let patchBody: { name?: string } | null = null
    let currentName = "Платформа"
    const fetchMock = installApiMock(
      ownerRoutes({
        "GET /api/workspaces/platform": () => jsonResponse({ ...workspaceDetail, name: currentName }),
        "PATCH /api/workspaces/platform": async (request) => {
          const body = (await request.json()) as { name?: string }
          patchBody = body
          currentName = body.name ?? currentName
          return jsonResponse({ ...workspaceDetail, name: currentName })
        },
      }),
    )
    const user = userEvent.setup()
    renderApp("/workspace")

    const value = await screen.findByRole("button", { name: "Название пространства" })
    await user.click(value)
    const input = screen.getByRole("textbox", { name: "Название пространства" })
    await user.clear(input)
    await user.type(input, "Платформа 2")
    await user.keyboard("{Enter}")

    await waitFor(() => {
      expect(patchBody).toEqual({ name: "Платформа 2" })
    })
    expect(callsTo(fetchMock, "PATCH", "/api/workspaces/platform")).toHaveLength(1)
    expect(
      await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа 2»" }),
    ).toBeInTheDocument()
  })

  it("changes a member role and removes a member", async () => {
    await i18n.changeLanguage("ru")
    let roleBody: unknown = null
    const fetchMock = installApiMock(
      ownerRoutes({
        [`PATCH /api/workspaces/platform/members/${graceUserId}`]: async (request) => {
          roleBody = await request.json()
          return jsonResponse({ ...graceMember, role: "editor" })
        },
        [`DELETE /api/workspaces/platform/members/${graceUserId}`]: () =>
          new Response(null, { status: 204 }),
      }),
    )
    const user = userEvent.setup()
    renderApp("/workspace")

    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument()
    const row = screen.getByText("Grace Hopper").closest("tr")
    expect(row).not.toBeNull()
    if (row === null) return
    await user.click(within(row).getByRole("button", { name: "Редактор" }))

    await waitFor(() => {
      expect(roleBody).toEqual({ role: "editor" })
    })
    expect(callsTo(fetchMock, "PATCH", `/api/workspaces/platform/members/${graceUserId}`)).toHaveLength(
      1,
    )

    await waitFor(() => {
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument()
    })
    const removeRow = screen.getByText("Grace Hopper").closest("tr")
    expect(removeRow).not.toBeNull()
    if (removeRow === null) return
    await user.click(within(removeRow).getByRole("button", { name: "Удалить" }))
    const confirm = await screen.findByRole("dialog", { name: "Удалить участника?" })
    expect(
      callsTo(fetchMock, "DELETE", `/api/workspaces/platform/members/${graceUserId}`),
    ).toHaveLength(0)
    expect(
      within(confirm).getByText("Grace Hopper потеряет доступ к пространству и его проектам."),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(within(confirm).getByRole("button", { name: "Оставить" })).toHaveFocus()
    })
    await user.click(within(confirm).getByRole("button", { name: "Удалить участника" }))
    await waitFor(() => {
      expect(
        callsTo(fetchMock, "DELETE", `/api/workspaces/platform/members/${graceUserId}`),
      ).toHaveLength(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Удалить участника?" })).not.toBeInTheDocument()
    })
  })

  it("opens the invite sheet from the owner-only action", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      ...ownerRoutes(),
      "POST /api/workspaces/platform/invitations": () =>
        jsonResponse(
          {
            invitation: pendingInvitation,
            token: "invite-token-42",
            link: "https://intentra.test/invite#invite-token-42",
            emailSent: false,
          },
          201,
        ),
    })
    const user = userEvent.setup()
    renderApp("/workspace")

    await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа»" })
    await user.click(screen.getByRole("button", { name: "Пригласить участника" }))

    expect(
      await screen.findByRole("dialog", { name: "Пригласить участника" }),
    ).toBeInTheDocument()
  })

  it("revokes a pending invitation and shows the revoked status", async () => {
    await i18n.changeLanguage("ru")
    let revoked = false
    const fetchMock = installApiMock(
      ownerRoutes({
        "GET /api/workspaces/platform/invitations": () =>
          jsonResponse({
            items: [
              revoked
                ? { ...pendingInvitation, status: "revoked", revokedAt: isoNow }
                : pendingInvitation,
              acceptedInvitation,
            ],
          }),
        [`DELETE /api/workspaces/platform/invitations/${pendingInvitation.id}`]: () => {
          revoked = true
          return new Response(null, { status: 204 })
        },
      }),
    )
    const user = userEvent.setup()
    renderApp("/workspace")

    const row = (await screen.findByText("bob@example.com")).closest("tr")
    expect(row).not.toBeNull()
    if (row === null) return
    await user.click(within(row).getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать приглашение?" })
    expect(
      callsTo(fetchMock, "DELETE", `/api/workspaces/platform/invitations/${pendingInvitation.id}`),
    ).toHaveLength(0)
    expect(
      within(confirm).getByText(
        "Ссылка перестанет работать, приглашение останется в списке как отозванное.",
      ),
    ).toBeInTheDocument()
    await user.click(within(confirm).getByRole("button", { name: "Отозвать приглашение" }))

    await waitFor(() => {
      expect(
        callsTo(fetchMock, "DELETE", `/api/workspaces/platform/invitations/${pendingInvitation.id}`),
      ).toHaveLength(1)
    })
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Отозвать приглашение?" }),
      ).not.toBeInTheDocument()
    })
    expect(await screen.findByText("Отозвано")).toBeInTheDocument()

    const acceptedRow = screen.getByText("Ссылка").closest("tr")
    expect(acceptedRow).not.toBeNull()
    if (acceptedRow === null) return
    expect(
      within(acceptedRow).queryByRole("button", { name: "Отозвать" }),
    ).not.toBeInTheDocument()
  })

  it("keeps the revoke error in the dialog and shows it in the banner after close", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(
      ownerRoutes({
        [`DELETE /api/workspaces/platform/invitations/${pendingInvitation.id}`]: () =>
          jsonResponse({ code: "CONFLICT", message: "Invitation already accepted" }, 409),
      }),
    )
    const user = userEvent.setup()
    renderApp("/workspace")

    const row = (await screen.findByText("bob@example.com")).closest("tr")
    expect(row).not.toBeNull()
    if (row === null) return
    await user.click(within(row).getByRole("button", { name: "Отозвать" }))
    const confirm = await screen.findByRole("dialog", { name: "Отозвать приглашение?" })
    await user.click(within(confirm).getByRole("button", { name: "Отозвать приглашение" }))

    expect(
      await within(confirm).findByText(
        "Данные уже существуют или конфликтуют с текущим состоянием.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("dialog", { name: "Отозвать приглашение?" })).toBeInTheDocument()
    expect(
      callsTo(fetchMock, "DELETE", `/api/workspaces/platform/invitations/${pendingInvitation.id}`),
    ).toHaveLength(1)

    await user.click(within(confirm).getByRole("button", { name: "Оставить" }))
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Отозвать приглашение?" }),
      ).not.toBeInTheDocument()
    })
    expect(
      await screen.findByText("Данные уже существуют или конфликтуют с текущим состоянием."),
    ).toBeInTheDocument()
  })

  it("lets a member leave with a named consequence and returns to work", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(
      ownerRoutes({
        "POST /api/workspaces/platform/leave": () => new Response(null, { status: 204 }),
      }),
    )
    const user = userEvent.setup()
    const view = renderApp("/workspace")

    await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа»" })
    await user.click(screen.getByRole("button", { name: "Покинуть пространство" }))
    const confirm = await screen.findByRole("dialog", { name: "Покинуть пространство «Платформа»?" })
    expect(within(confirm).getByText(/Раннеры останутся в аккаунте/)).toBeInTheDocument()
    await waitFor(() => {
      expect(within(confirm).getByRole("button", { name: "Остаться" })).toHaveFocus()
    })
    await user.click(within(confirm).getByRole("button", { name: "Покинуть пространство" }))

    await waitFor(() => {
      expect(callsTo(fetchMock, "POST", "/api/workspaces/platform/leave")).toHaveLength(1)
    })
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/work")
    })
    expect(callsTo(fetchMock, "GET", "/api/me/context").length).toBeGreaterThanOrEqual(2)
  })

  it("requires the workspace key before deleting and returns to work", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(
      ownerRoutes({
        "DELETE /api/workspaces/platform": () => new Response(null, { status: 204 }),
      }),
    )
    const user = userEvent.setup()
    const view = renderApp("/workspace")

    await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа»" })
    await user.click(screen.getByRole("button", { name: "Удалить пространство" }))
    const dialog = await screen.findByRole("dialog", { name: "Удалить пространство «Платформа»?" })
    expect(within(dialog).getByText(/без возможности восстановления/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Раннеры останутся в аккаунтах владельцев/)).toBeInTheDocument()
    const confirm = within(dialog).getByRole("button", { name: "Удалить пространство" })
    expect(confirm).toBeDisabled()
    expect(callsTo(fetchMock, "DELETE", "/api/workspaces/platform")).toHaveLength(0)

    const key = within(dialog).getByLabelText(
      "Введите ключ пространства platform для подтверждения",
    )
    await user.type(key, "wrong")
    expect(confirm).toBeDisabled()
    await user.clear(key)
    await user.type(key, "platform")
    expect(confirm).toBeEnabled()
    await user.click(confirm)

    await waitFor(() => {
      expect(callsTo(fetchMock, "DELETE", "/api/workspaces/platform")).toHaveLength(1)
    })
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/work")
    })
    expect(callsTo(fetchMock, "GET", "/api/me/context").length).toBeGreaterThanOrEqual(2)
  })

  it("keeps the last-owner leave error in the dialog", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock(
      ownerRoutes({
        "POST /api/workspaces/platform/leave": () =>
          jsonResponse({ code: "CONFLICT", message: "Cannot remove the last workspace owner" }, 409),
      }),
    )
    const user = userEvent.setup()
    const view = renderApp("/workspace")

    await screen.findByRole("heading", { level: 1, name: "Пространство «Платформа»" })
    await user.click(screen.getByRole("button", { name: "Покинуть пространство" }))
    const confirm = await screen.findByRole("dialog", { name: "Покинуть пространство «Платформа»?" })
    await user.click(within(confirm).getByRole("button", { name: "Покинуть пространство" }))

    expect(
      await within(confirm).findByText(
        "Вы последний владелец пространства. Назначьте другого владельца, прежде чем покидать пространство.",
      ),
    ).toBeInTheDocument()
    expect(callsTo(fetchMock, "POST", "/api/workspaces/platform/leave")).toHaveLength(1)
    expect(view.router.state.location.pathname).toBe("/workspace")
  });
})
