import { QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { member, project, user } from "../test/fixtures"
import { createTestQueryClient, renderApp } from "../test/render"
import { ThemeProvider } from "../theme/ThemeProvider"
import { MotionProvider } from "../motion/MotionProvider"
import { SignedInRedirect } from "./SignedInRedirect"

const renderSignedIn = (initialPath: string) => {
  installApiMock({ "GET /api/auth/me": () => jsonResponse(user) })
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <SignedInRedirect />
        <Outlet />
      </>
    ),
  })
  const landingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <h1>Landing</h1>,
  })
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <h1>Login</h1>,
  })
  const overviewRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/overview",
    component: () => <h1>Overview</h1>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([landingRoute, loginRoute, overviewRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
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
  return router
}

describe("SignedInRedirect", () => {
  it("redirects a signed-in visitor from the landing and login to overview", async () => {
    await i18n.changeLanguage("ru")

    const fromLanding = renderSignedIn("/")
    await waitFor(() => {
      expect(fromLanding.state.location.pathname).toBe("/overview")
    })
    expect(fromLanding.history.length).toBe(1)
    cleanup()

    const fromLogin = renderSignedIn("/login")
    await waitFor(() => {
      expect(fromLogin.state.location.pathname).toBe("/overview")
    })
    expect(fromLogin.history.length).toBe(1)
  })

  it("replaces the public route through the real route graph", async () => {
    await i18n.changeLanguage("ru")
    const signedInRoutes = () => ({
      "GET /api/auth/me": () => jsonResponse(user),
      "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
      "GET /api/projects/alpha/members": () =>
        jsonResponse({ items: [member("owner")], nextCursor: null }),
    })

    installApiMock(signedInRoutes())
    const fromLanding = renderApp("/")
    await waitFor(() => {
      expect(fromLanding.router.state.location.pathname).toBe("/overview")
    })
    expect(fromLanding.router.history.length).toBe(1)
    fromLanding.unmount()

    installApiMock(signedInRoutes())
    const fromLogin = renderApp("/login")
    await waitFor(() => {
      expect(fromLogin.router.state.location.pathname).toBe("/overview")
    })
    expect(fromLogin.router.history.length).toBe(1)
  })
})
