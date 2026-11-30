import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext } from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { ProjectSwitcher } from "./ProjectSwitcher"

const PROJECTS = [
  { key: "alpha", name: "Alpha", role: "owner" as const, counts: { members: 1, runners: 1 } },
  { key: "beta", name: "Beta", role: "editor" as const, counts: { members: 2, runners: 0 } },
]

const authMePatches = (fetchMock: ReturnType<typeof installApiMock>) =>
  fetchMock.mock.calls.filter(([request]) => {
    const url = new URL(request.url, "http://localhost")
    return request.method.toUpperCase() === "PATCH" && url.pathname === "/api/auth/me"
  })

const renderSwitcher = (path = "/overview") =>
  renderMiniRouter(
    path,
    () => (
      <ProjectSwitcher
        projects={PROJECTS}
        currentKey="alpha"
              />
    ),
    SHELL_ROUTES,
  )

const installPatch = () =>
  installApiMock({
    "PATCH /api/auth/me": () => jsonResponse({ ...meContext.user, activeProject: "beta" }),
  })

describe("ProjectSwitcher", () => {
  it("persists the active project and keeps the global surface", async () => {
    await i18n.changeLanguage("ru")
    const fetchMock = installPatch()
    const user = userEvent.setup()
    const view = await renderSwitcher()

    await user.click(screen.getByRole("button", { name: /Beta/ }))

    const patches = authMePatches(fetchMock)
    await waitFor(() => {
      expect(patches).toHaveLength(1)
    })
    const request = patches[0]?.[0]
    if (request === undefined) throw new Error("expected a PATCH /api/auth/me request")
    const body: unknown = await request.clone().json()
    expect(body).toEqual({ activeProject: "beta" })
    expect(view.state.location.pathname).toBe("/overview")
  })

  it("moves a project-owned surface to the chosen project", async () => {
    await i18n.changeLanguage("ru")
    installPatch()
    const user = userEvent.setup()
    const view = await renderSwitcher("/projects/alpha")

    await user.click(screen.getByRole("button", { name: /Beta/ }))

    await waitFor(() => {
      expect(view.state.location.pathname).toBe("/projects/beta")
    })
  })

  it("marks the active project and calls the close handler after a choice", async () => {
    await i18n.changeLanguage("ru")
    installPatch()
    const user = userEvent.setup()
    let closed = 0
    await renderMiniRouter(
      "/overview",
      () => (
        <ProjectSwitcher
          projects={PROJECTS}
          currentKey="alpha"
                      onSwitch={() => {
            closed += 1
          }}
        />
      ),
      SHELL_ROUTES,
    )

    expect(screen.getByRole("button", { name: /Alpha/ })).toHaveAttribute("aria-current", "true")
    await user.click(screen.getByRole("button", { name: /Beta/ }))
    expect(closed).toBe(1)
  })
})
