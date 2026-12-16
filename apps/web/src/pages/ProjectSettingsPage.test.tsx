import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { meContext, member, project, runnerSummaryList, user } from "../test/fixtures"
import { createWaitingUpdateManager } from "../test/pwaUpdate"
import { renderApp } from "../test/render"

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("owner")], nextCursor: null }),
  "GET /api/projects/alpha/runners": () => jsonResponse(runnerSummaryList),
}

describe("ProjectSettingsPage", () => {
  it("shows the project runner binding and opens the connect sheet", async () => {
    await i18n.changeLanguage("ru")
    installApiMock(routes)
    const user = userEvent.setup()
    renderApp("/projects/alpha/settings")

    expect(
      await screen.findByRole("heading", { name: "Раннеры проекта" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("build-box")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Открыть раннеров" })).toHaveAttribute(
      "href",
      "/projects/alpha/runners",
    )
    await user.click(screen.getByRole("button", { name: "Подключить раннер" }))
    expect(
      await screen.findByRole("dialog", { name: "Подключить раннер" }),
    ).toBeInTheDocument()
  })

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
