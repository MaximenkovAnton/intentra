import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { renderWithProviders } from "../../test/render"
import { InviteMemberSheet } from "./InviteMemberSheet"

const invitation = {
  id: "00000000-0000-4000-8000-000000000050",
  email: null,
  role: "editor",
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  expiresAt: "2026-01-08T00:00:00.000Z",
  acceptedAt: null,
}

const copyResponse = {
  invitation,
  token: "invite-token-42",
  link: "https://intentra.test/invite#invite-token-42",
  emailSent: false,
}

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, "clipboard", clipboard ?? { value: undefined })
})

describe("InviteMemberSheet", () => {
  it("sends the email and the selected role", async () => {
    await i18n.changeLanguage("ru")
    let postBody: unknown = null
    installApiMock({
      "POST /api/workspaces/platform/invitations": async (request) => {
        postBody = await request.json()
        return jsonResponse(copyResponse, 201)
      },
    })
    const user = userEvent.setup()
    renderWithProviders(
      <InviteMemberSheet open workspaceKey="platform" onClose={vi.fn()} />,
    )

    const dialog = await screen.findByRole("dialog", { name: "Пригласить участника" })
    await user.type(within(dialog).getByLabelText("Email участника"), "bob@example.com")
    await user.click(within(dialog).getByRole("button", { name: "Редактор" }))
    await user.click(within(dialog).getByRole("button", { name: "Пригласить" }))

    await waitFor(() => {
      expect(postBody).toEqual({ email: "bob@example.com", role: "editor" })
    })
    expect(await within(dialog).findByText(copyResponse.link)).toBeInTheDocument()
    expect(within(dialog).queryByText(copyResponse.token)).not.toBeInTheDocument()
  })

  it("sends a null email for a link invitation and copies the returned link", async () => {
    await i18n.changeLanguage("ru")
    let postBody: unknown = null
    installApiMock({
      "POST /api/workspaces/platform/invitations": async (request) => {
        postBody = await request.json()
        return jsonResponse(copyResponse, 201)
      },
    })
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined)
    renderWithProviders(
      <InviteMemberSheet open workspaceKey="platform" onClose={vi.fn()} />,
    )

    const dialog = await screen.findByRole("dialog", { name: "Пригласить участника" })
    await user.click(within(dialog).getByRole("button", { name: "Пригласить" }))

    await waitFor(() => {
      expect(postBody).toEqual({ email: null, role: "viewer" })
    })
    await screen.findByText(copyResponse.link)
    await user.click(within(dialog).getByRole("button", { name: "Скопировать" }))
    expect(writeText).toHaveBeenCalledWith(copyResponse.link)
  })

  it("reports an invalid email and does not send it", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installApiMock({})
    const user = userEvent.setup()
    renderWithProviders(
      <InviteMemberSheet open workspaceKey="platform" onClose={vi.fn()} />,
    )

    const dialog = await screen.findByRole("dialog", { name: "Пригласить участника" })
    const email = within(dialog).getByLabelText("Email участника")
    expect(email).toHaveAttribute("autocomplete", "off")
    await user.type(email, "not-an-email")
    await user.click(within(dialog).getByRole("button", { name: "Пригласить" }))

    const alert = within(dialog).getByRole("alert")
    expect(alert).toHaveTextContent("Введите корректный email.")
    expect(email).toHaveFocus()
    expect(email).toHaveAttribute("aria-invalid", "true")
    const describedBy = email.getAttribute("aria-describedby")
    expect(describedBy).not.toBeNull()
    expect(describedBy?.split(" ")).toContain(alert.id)
    expect(
      fetchMock.mock.calls.filter(([request]) => request.method === "POST"),
    ).toHaveLength(0)
  })

  it("renders as a side sheet with room for every role at desktop width", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({})
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(min-width: 1200px)",
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    )
    renderWithProviders(
      <InviteMemberSheet open workspaceKey="platform" onClose={vi.fn()} />,
    )

    const dialog = await screen.findByRole("dialog", { name: "Пригласить участника" })
    expect(within(dialog).getByRole("button", { name: "Владелец" })).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Редактор" })).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Наблюдатель" })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.querySelector(".p-sheet--side")).not.toBeNull()
    })
  })

  it("closes on Escape", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({})
    const onClose = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <InviteMemberSheet open workspaceKey="platform" onClose={onClose} />,
    )

    await screen.findByRole("dialog", { name: "Пригласить участника" })
    await user.keyboard("{Escape}")

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled()
    })
  })
})
