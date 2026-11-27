import { QueryClientProvider } from "@tanstack/react-query"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { useMyProjectRole, useProjects } from "../../api/queries"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { member, project, user } from "../../test/fixtures"
import { createTestQueryClient } from "../../test/render"
import { ThemeProvider } from "../../theme/ThemeProvider"
import { TopBar } from "./TopBar"

const TopBarHarness = ({ onLogout }: { onLogout: () => void }) => {
  const projects = useProjects()
  const role = useMyProjectRole("alpha")
  const items = projects.data?.items ?? []
  const currentName = items.find((item) => item.key === "alpha")?.name

  return (
    <TopBar
      projects={items}
      currentKey="alpha"
      currentName={currentName}
      role={role}
      onLogout={onLogout}
    />
  )
}

const renderTopBar = (onLogout: () => void) =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ThemeProvider>
        <TopBarHarness onLogout={onLogout} />
      </ThemeProvider>
    </QueryClientProvider>,
  )

describe("TopBar", () => {
  it("shows the current project role without invented counts", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    const onLogout = vi.fn()
    const view = userEvent.setup()
    renderTopBar(onLogout)

    const trigger = await screen.findByRole("button", { name: /Alpha/ })
    await screen.findByRole("button", { name: "Выйти" })

    expect(trigger).toHaveAttribute("data-role", "owner")
    expect(trigger).toHaveTextContent("Alpha")
    expect(trigger).toHaveTextContent("alpha")
    expect(trigger).toHaveTextContent("Владелец")
    expect(trigger).toHaveAttribute("aria-haspopup")
    expect(trigger).toHaveAttribute("aria-expanded", "false")

    await view.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")

    const listId = trigger.getAttribute("aria-controls")
    expect(listId).not.toBeNull()
    const list = listId === null ? null : document.getElementById(listId)
    expect(list).not.toBeNull()
    if (list === null) throw new Error("project list is missing")

    expect(within(list).getByText("Alpha")).toBeInTheDocument()
    expect(within(list).getByText("alpha")).toBeInTheDocument()
    expect(list).not.toHaveTextContent("Владелец")
    expect(list).not.toHaveTextContent("участников")
    expect(list).not.toHaveTextContent("раннеров")

    expect(screen.queryByText(/участников/)).toBeNull()
    expect(screen.queryByText(/раннеров/)).toBeNull()
    expect(screen.queryByRole("button", { name: /уведомлен|палитр|поиск/i })).toBeNull()
    expect(document.querySelectorAll("[data-counter]")).toHaveLength(0)

    expect(screen.getByRole("group", { name: "Тема" })).toBeInTheDocument()

    await view.click(screen.getByRole("button", { name: "Выйти" }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})
