import { useQuery } from "@tanstack/react-query"
import { QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { ApiRequestError } from "../api/errors"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { member, user } from "../test/fixtures"
import { createTestQueryClient, renderApp } from "../test/render"
import { ThemeProvider } from "../theme/ThemeProvider"
import { MotionProvider } from "../motion/MotionProvider"
import { SessionExpiryRedirect } from "./SessionExpiryRedirect"

const Failing = ({ id, delay }: { id: string; delay: number }) => {
  useQuery({
    queryKey: ["session-expiry", id],
    retry: false,
    queryFn: () =>
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => {
          reject(new ApiRequestError("expired", "AUTH_REQUIRED", 401))
        }, delay)
      }),
  })
  return null
}

type Resolved = { toLocation: { pathname: string; href: string } }

const renderExpiring = () => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <SessionExpiryRedirect />
        <Failing id="late" delay={60} />
        <Outlet />
      </>
    ),
  })
  const todayRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/today",
    component: () => (
      <>
        <Failing id="early" delay={0} />
        <h1>Today</h1>
      </>
    ),
  })
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    validateSearch: (search: Record<string, unknown>): { returnTo?: string } => ({
      returnTo: typeof search.returnTo === "string" ? search.returnTo : undefined,
    }),
    component: () => <h1>Login</h1>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([todayRoute, loginRoute]),
    history: createMemoryHistory({ initialEntries: ["/today"] }),
  })
  const loginVisits: string[] = []
  router.subscribe("onResolved", (event: Resolved) => {
    if (event.toLocation.pathname === "/login") loginVisits.push(event.toLocation.href)
  })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ThemeProvider>
        <MotionProvider>
          <RouterProvider router={router} />
        </MotionProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return { router, loginVisits }
}

describe("SessionExpiryRedirect", () => {
  it("redirects once when a query loses the session", async () => {
    await i18n.changeLanguage("ru")
    const { router, loginVisits } = renderExpiring()

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login")
    })
    expect((router.state.location.search as { returnTo?: string }).returnTo).toBe("/today")

    await new Promise((resolve) => setTimeout(resolve, 180))
    expect(loginVisits).toHaveLength(1)
  })

  it("stays on /login after a shell query loses the session", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/projects": () =>
        jsonResponse({ code: "AUTH_REQUIRED", message: "Authentication required" }, 401),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })
    const history = createMemoryHistory({ initialEntries: ["/settings"] })
    const replace = history.replace
    const loginAttempts: string[] = []
    history.replace = (href, state, options) => {
      if (href.startsWith("/login")) {
        loginAttempts.push(href)
        if (loginAttempts.length > 1) return
      }
      return replace(href, state, options)
    }
    const view = renderApp("/settings", history)

    await waitFor(() => {
      expect(loginAttempts).toHaveLength(1)
    })
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(loginAttempts).toHaveLength(1)
    expect(view.router.state.location.pathname).toBe("/login")
    expect(await screen.findByRole("heading", { name: "Вход в Intentra" })).toBeInTheDocument()
  })
})
