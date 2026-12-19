import { QueryClientProvider } from "@tanstack/react-query"
import type { WorkView } from "@intentra/contracts"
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
import { adminMeContext, meContext, today } from "./fixtures"
import { createTestQueryClient } from "./render"

export type MiniRoute = { path: string; element?: ReactNode }

export const SHELL_ROUTES: readonly MiniRoute[] = [
  { path: "/work", element: <h1>Работа</h1> },
  { path: "/overview", element: <h1>Обзор</h1> },
  { path: "/intents", element: <h1>Интенты</h1> },
  { path: "/projects", element: <h1>Проекты</h1> },
  { path: "/projects/$key", element: <h1>Alpha</h1> },
  { path: "/runners", element: <h1>Раннеры</h1> },
  { path: "/memory", element: <h1>Память</h1> },
  { path: "/settings", element: <h1>Настройки</h1> },
  { path: "/agents", element: <h1>Агенты</h1> },
  { path: "/notifications", element: <h1>Уведомления</h1> },
]

const emptyNotifications = { items: [], nextCursor: null, unreadCount: 0 }

export const installShellApi = (
  options: { isAdmin?: boolean; work?: WorkView } = {},
): ReturnType<typeof installApiMock> => {
  const context = options.isAdmin === true ? adminMeContext : meContext
  const work = options.work
  return installApiMock({
    "GET /api/me/context": () => jsonResponse(context),
    "GET /api/auth/me": () => jsonResponse(context.user),
    "GET /api/today": () => jsonResponse(today),
    "GET /api/notifications": () => jsonResponse(emptyNotifications),
    "GET /api/notifications/unread-count": () => jsonResponse({ count: 0 }),
    ...(work === undefined
      ? {}
      : { "GET /api/workspaces/platform/work": () => jsonResponse(work) }),
  })
}

export const renderMiniRouter = async (
  initialPath: string,
  root: () => ReactNode,
  routes: readonly MiniRoute[],
  queryClient: ReturnType<typeof createTestQueryClient> = createTestQueryClient(),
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
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MotionProvider>
          <RouterProvider router={router} />
        </MotionProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return router
}
