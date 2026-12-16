import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { render } from "@testing-library/react"
import type { RenderResult } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { MotionProvider } from "../motion/MotionProvider"
import { createAppRouter } from "../router"
import type { AppRouter } from "../router"
import { ThemeProvider } from "../theme/ThemeProvider"

export const createTestQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Number.POSITIVE_INFINITY,
      },
      mutations: {
        retry: false,
      },
    },
  })

const AppProviders = ({ queryClient, children }: { queryClient: QueryClient; children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <MotionProvider>{children}</MotionProvider>
    </ThemeProvider>
  </QueryClientProvider>
)

export const TestProviders = ({ children }: { children: ReactNode }) => (
  <AppProviders queryClient={createTestQueryClient()}>{children}</AppProviders>
)

export const renderWithProviders = (ui: ReactElement): RenderResult =>
  render(<TestProviders>{ui}</TestProviders>)

export const renderWithRouter = (ui: ReactElement): RenderResult => {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => ui }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  return render(
    <AppProviders queryClient={createTestQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  )
}

export const createTestRouter = (
  initialPath: string,
  queryClient: QueryClient = createTestQueryClient(),
  history = createMemoryHistory({ initialEntries: [initialPath] }),
): { router: AppRouter; queryClient: QueryClient } => ({
  router: createAppRouter(queryClient, history),
  queryClient,
})

export const renderApp = (
  initialPath: string,
  history?: ReturnType<typeof createMemoryHistory>,
): RenderResult & { router: AppRouter; queryClient: QueryClient } => {
  const { router, queryClient } = createTestRouter(initialPath, undefined, history)
  const view = render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return { ...view, router, queryClient }
}
