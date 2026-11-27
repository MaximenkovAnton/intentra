import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { renderMiniRouter } from "../../test/miniRouter"
import { ProjectSwitcher } from "./ProjectSwitcher"

const PROJECTS = [
  { key: "alpha", name: "Alpha" },
  { key: "beta", name: "Beta" },
]

describe("ProjectSwitcher", () => {
  it("navigates to the chosen project and shows no invented counts", async () => {
    await i18n.changeLanguage("ru")
    const user = userEvent.setup()
    const router = await renderMiniRouter(
      "/projects/alpha",
      () => (
        <ProjectSwitcher
          projects={PROJECTS}
          currentKey="alpha"
          currentName="Alpha"
          role="owner"
        />
      ),
      [{ path: "/projects/$key", element: <h1>Project</h1> }],
    )

    const trigger = screen.getByRole("button", { name: /Alpha/ })
    expect(trigger).toHaveAttribute("aria-haspopup", "menu")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveAttribute("aria-controls")
    expect(screen.getByText("Владелец")).toBeInTheDocument()

    await user.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText("Beta")).toBeInTheDocument()
    expect(screen.queryByText(/участников/i)).toBeNull()
    expect(screen.queryByText(/раннеров/i)).toBeNull()

    await user.click(screen.getByRole("link", { name: /Beta/ }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/projects/beta")
    })

    await user.click(trigger)
    await screen.findByRole("link", { name: /Beta/ })
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("link", { name: /Beta/ })).toBeNull()
    })
    expect(trigger).toHaveFocus()
  })
})
