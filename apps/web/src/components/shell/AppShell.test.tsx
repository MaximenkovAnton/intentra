import { QueryClientProvider } from "@tanstack/react-query"
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { member, project, user } from "../../test/fixtures"
import { createTestQueryClient } from "../../test/render"
import { ThemeProvider } from "../../theme/ThemeProvider"
import { AppShell } from "./AppShell"

const ShellLayout = () => (
  <AppShell projectKey="alpha">
    <Outlet />
  </AppShell>
)

const renderShell = (initialPath: string) => {
  const rootRoute = createRootRoute({ component: ShellLayout })
  const projectsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/projects",
    component: () => <p>projects surface</p>,
  })
  const runnersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runners",
    component: () => <p>runners surface</p>,
  })
  const memoryRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/memory",
    component: () => <p>memory surface</p>,
  })
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <p>settings surface</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([projectsRoute, runnersRoute, memoryRoute, settingsRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })

  installApiMock({
    "GET /api/auth/me": () => jsonResponse(user),
    "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
    "GET /api/projects/alpha/members": () =>
      jsonResponse({ items: [member("owner")], nextCursor: null }),
  })

  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

const readStyles = (name: string): string =>
  readFileSync(resolve(process.cwd(), "src/styles", name), "utf8")

describe("AppShell", () => {
  it("renders the skeleton, the skip link and existing-route navigation", async () => {
    await i18n.changeLanguage("ru")
    const view = userEvent.setup()
    renderShell("/projects")
    await screen.findAllByText("Alpha")

    const skipLink = screen.getByRole("link", { name: "Перейти к содержимому" })
    expect(skipLink).toHaveAttribute("href", "#main-content")
    expect(skipLink).toHaveClass("p-skip-link")
    expect(screen.getAllByRole("link")[0]).toBe(skipLink)

    const main = document.getElementById("main-content")
    expect(main).not.toBeNull()
    expect(main?.tagName).toBe("MAIN")
    expect(main).toHaveAttribute("tabindex", "-1")

    await view.tab()
    expect(skipLink).toHaveFocus()
    await view.keyboard("{Enter}")
    expect(main).toHaveFocus()

    const routeHrefs = Array.from(
      new Set(
        Array.from(document.querySelectorAll("a[href^='/']")).map((link) =>
          link.getAttribute("href"),
        ),
      ),
    ).sort()
    expect(routeHrefs).toEqual(["/memory", "/projects", "/runners", "/settings"])
    expect(routeHrefs).toHaveLength(4)
    for (const forbidden of ["/today", "/intents", "/notifications", "/design"]) {
      expect(routeHrefs).not.toContain(forbidden)
    }

    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(3)

    const tokens = readStyles("tokens.css")
    expect(tokens).toContain("--sidebar-width: 240px")
    expect(tokens).toContain("--rail-width: 72px")
    expect(tokens).toContain("--bottom-bar-height: 64px")
    expect(tokens).toContain("84px")

    const shell = readStyles("shell.css")
    for (const literal of [
      "(max-width: 767px)",
      "(min-width: 768px)",
      "(max-width: 1199px)",
      "(min-width: 1200px)",
      ".p-shell__sidebar",
      ".p-shell__rail",
      ".p-shell__bottom",
      "env(safe-area-inset-bottom)",
      "scroll-padding-top",
    ]) {
      expect(shell).toContain(literal)
    }
  })
})
