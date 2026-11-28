import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, member, project, user } from "../test/fixtures"
import { createWaitingUpdateManager } from "../test/pwaUpdate"
import { renderApp } from "../test/render"

describe("ProjectMembersPage", () => {
  it("defers the update while the add-member form has unsaved input", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/me/context": () => jsonResponse(meContext),
      "GET /api/projects/alpha": () => jsonResponse(project),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    const userEventApi = userEvent.setup()
    renderApp("/projects/alpha/members")

    const email = await screen.findByLabelText("Email участника")
    await userEventApi.type(email, "bob@example.com")

    const { manager, postMessage } = createWaitingUpdateManager()
    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
  })
})
