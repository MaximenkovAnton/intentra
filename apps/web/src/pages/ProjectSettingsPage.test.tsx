import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, member, project, user } from "../test/fixtures"
import { createWaitingUpdateManager } from "../test/pwaUpdate"
import { renderApp } from "../test/render"

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("owner")], nextCursor: null }),
}

describe("ProjectSettingsPage", () => {
  it("defers the update while the edit form has unsaved input", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    const user = userEvent.setup()
    renderApp("/projects/alpha/settings")

    const nameInput = await screen.findByLabelText("Название")
    await user.type(nameInput, " Two")

    const { manager, postMessage } = createWaitingUpdateManager()
    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
  })
})
