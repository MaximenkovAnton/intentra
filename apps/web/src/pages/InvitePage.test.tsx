import { fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, user } from "../test/fixtures"
import { renderApp } from "../test/render"

const TOKEN = "invite-token-123"

const setLocation = (path: string): void => {
  window.history.replaceState(null, "", path)
}

const callsTo = (
  fetchMock: ReturnType<typeof installApiMock>,
  method: string,
  path: string,
) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === method && url.pathname === path
  })

beforeEach(() => {
  window.sessionStorage.clear()
  setLocation("/invite")
})

afterEach(() => {
  window.sessionStorage.clear()
  setLocation("/invite")
})

describe("InvitePage", () => {
  it("accepts the token from the fragment, sets the workspace and opens Work", async () => {
    await i18n.changeLanguage("ru")
    let acceptBody: unknown = null
    let contextBody: unknown = null
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "POST /api/invitations/accept": async (request) => {
        acceptBody = await request.json()
        return jsonResponse({ key: "platform", name: "Платформа", role: "viewer" })
      },
      "PATCH /api/me/context": async (request) => {
        contextBody = await request.json()
        return jsonResponse(meContext)
      },
    })
    setLocation(`/invite#${TOKEN}`)
    const { router } = renderApp("/invite")

    await waitFor(() => {
      expect(acceptBody).toEqual({ token: TOKEN })
    })
    await waitFor(() => {
      expect(contextBody).toEqual({ workspaceKey: "platform" })
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/work")
    })
    expect(callsTo(fetchMock, "GET", "/api/auth/me")).toHaveLength(1)
    expect(window.sessionStorage.getItem("intentra.invite.token")).toBeNull()
    expect(window.location.pathname).toBe("/invite")
    expect(window.location.hash).toBe("")
    expect(screen.queryByText(TOKEN)).not.toBeInTheDocument()
  })

  it("redirects an unauthenticated visitor to the login page with the return path", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({
      "GET /api/auth/me": () =>
        jsonResponse({ code: "AUTH_REQUIRED", message: "Authentication required" }, 401),
    })
    setLocation(`/invite#${TOKEN}`)
    const { router } = renderApp("/invite")

    expect(await screen.findByRole("heading", { level: 1, name: "Приглашение" })).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login")
    })
    expect(router.state.location.search).toMatchObject({ returnTo: "/invite" })
    expect(callsTo(fetchMock, "POST", "/api/invitations/accept")).toHaveLength(0)
  })

  it("renders the not found message for a 404 accept response", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "POST /api/invitations/accept": () =>
        jsonResponse({ code: "NOT_FOUND", message: "Not found" }, 404),
    })
    setLocation(`/invite#${TOKEN}`)
    renderApp("/invite")

    expect(
      await screen.findByText("Приглашение недействительно. Попросите новое у пространства."),
    ).toBeInTheDocument()
  })

  it("renders the wrong address message for a 403 accept response", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "POST /api/invitations/accept": () =>
        jsonResponse({ code: "FORBIDDEN", message: "Forbidden" }, 403),
    })
    setLocation(`/invite#${TOKEN}`)
    renderApp("/invite")

    expect(
      await screen.findByText("Приглашение выдано на другой адрес."),
    ).toBeInTheDocument()
  })

  it("renders the already a member message for a 409 accept response", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "POST /api/invitations/accept": () =>
        jsonResponse({ code: "CONFLICT", message: "Conflict" }, 409),
    })
    setLocation(`/invite#${TOKEN}`)
    renderApp("/invite")

    expect(
      await screen.findByText("Вы уже в этом пространстве."),
    ).toBeInTheDocument()
  })

  it("rejects an empty fragment without calling the API", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({})
    setLocation("/invite#")
    renderApp("/invite")

    expect(await screen.findByRole("heading", { level: 1, name: "Приглашение" })).toBeInTheDocument()
    expect(
      await screen.findByText("Ссылка-приглашение повреждена. Попросите новое у пространства."),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("rejects a token longer than 200 characters without calling the API", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({})
    setLocation(`/invite#${"a".repeat(201)}`)
    renderApp("/invite")

    expect(
      await screen.findByText("Ссылка-приглашение повреждена. Попросите новое у пространства."),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(window.sessionStorage.getItem("intentra.invite.token")).toBeNull()
  })

  it("keeps the invite token and retries after a failed context patch", async () => {
    await i18n.changeLanguage("ru")
    let patchCalls = 0
    const fetchMock = installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "POST /api/invitations/accept": () =>
        jsonResponse({ key: "platform", name: "Платформа", role: "viewer" }),
      "PATCH /api/me/context": () => {
        patchCalls += 1
        return patchCalls === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(meContext)
      },
    })
    setLocation(`/invite#${TOKEN}`)
    const { router } = renderApp("/invite")

    expect(
      await screen.findByText("Не удалось принять приглашение. Попробуйте ещё раз."),
    ).toBeInTheDocument()
    expect(window.sessionStorage.getItem("intentra.invite.token")).toBe(TOKEN)

    fireEvent.click(screen.getByRole("button", { name: "Повторить приглашение" }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/work")
    })
    expect(window.sessionStorage.getItem("intentra.invite.token")).toBeNull()
    expect(callsTo(fetchMock, "PATCH", "/api/me/context")).toHaveLength(2)
  })

  it("does not show the broken link after the accept succeeded", async () => {
    await i18n.changeLanguage("ru")
    let patchCalls = 0
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "POST /api/invitations/accept": () =>
        jsonResponse({ key: "platform", name: "Платформа", role: "viewer" }),
      "PATCH /api/me/context": () => {
        patchCalls += 1
        return patchCalls === 1
          ? jsonResponse({ code: "INTERNAL", message: "boom" }, 500)
          : jsonResponse(meContext)
      },
    })
    setLocation(`/invite#${TOKEN}`)
    const first = renderApp("/invite")

    expect(
      await screen.findByText("Не удалось принять приглашение. Попробуйте ещё раз."),
    ).toBeInTheDocument()
    expect(window.sessionStorage.getItem("intentra.invite.token")).toBe(TOKEN)
    first.unmount()

    const second = renderApp("/invite")

    await waitFor(() => {
      expect(second.router.state.location.pathname).toBe("/work")
    })
    expect(window.sessionStorage.getItem("intentra.invite.token")).toBeNull()
    expect(
      screen.queryByText("Ссылка-приглашение повреждена. Попросите новое у пространства."),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText("Приглашение недействительно. Попросите новое у пространства."),
    ).not.toBeInTheDocument()
  })
})
