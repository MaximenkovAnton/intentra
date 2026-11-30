import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./i18n"
import "./styles/tokens.css"
import "./styles/fonts.css"
import "./styles/base.css"
import "./styles/primitives.css"
import "./styles/public.css"
import "./styles/landing.css"
import "./styles/shell.css"
import "./styles/notifications.css"
import "./styles/channels.css"
import "./styles/memory.css"
import "./styles/screens.css"
import "./styles/app.css"
import { meQueryOptions } from "./api/queries"
import { MotionProvider } from "./motion/MotionProvider"
import { readCache } from "./pwa/readCache"
import { startPwaRuntime } from "./pwa/runtime"
import { createAppRouter } from "./router"
import { ThemeProvider } from "./theme/ThemeProvider"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
})

const resolveOwner = async (): Promise<string> => {
  const me = await queryClient.fetchQuery({ ...meQueryOptions, staleTime: 0 })
  return me.id
}

const bootstrap = async (): Promise<void> => {
  await readCache.restore(queryClient, { resolveOwner })
  const router = createAppRouter(queryClient)
  startPwaRuntime({
    queryClient,
    onSignOut: () => {
      void router.navigate({ to: "/login", replace: true })
    },
  })

  const container = document.getElementById("root")
  if (container === null) throw new Error("Root element not found")

  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <MotionProvider>
            <RouterProvider router={router} />
          </MotionProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}

void bootstrap()
