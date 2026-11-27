import { QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { MotionProvider } from "../motion/MotionProvider"
import { ThemeProvider } from "../theme/ThemeProvider"
import { installApiMock, jsonResponse } from "./apiMock"
import { member, project, user } from "./fixtures"
import { createTestQueryClient } from "./render"

export type MiniRoute = { path: string; element?: ReactNode }

export const SHELL_ROUTES: readonly MiniRoute[] = [
  { path: "/today", element: <h1>Сегодня</h1> },
  { path: "/intents", element: <h1>Интенты</h1> },
  { path: "/projects", element: <h1>Проекты</h1> },
  { path: "/projects/$key", element: <h1>Alpha</h1> },
  { path: "/runners", element: <h1>Runner’ы</h1> },
  { path: "/memory", element: <h1>Память</h1> },
  { path: "/settings", element: <h1>Настройки</h1> },
]

export const installShellApi = () =>
  installApiMock({
    "GET /api/auth/me": () => jsonResponse(user),
    "GET /api/projects": () => jsonResponse({ items: [project], nextCursor: null }),
    "GET /api/projects/alpha/members": () =>
      jsonResponse({ items: [member("owner")], nextCursor: null }),
  })

export const renderMiniRouter = async (
  initialPath: string,
  root: () => ReactNode,
  routes: readonly MiniRoute[],
) => {
  const rootRoute = createRootRoute({ component: root })
  const children = routes.map((route) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: route.path,
      component: () => <>{route.element ?? null}</>,
    }),
  )
  const router = createRouter({
    routeTree: rootRoute.addChildren(children),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  await router.load()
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
