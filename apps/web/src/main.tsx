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
import "./styles/shell.css"
import "./styles/notifications.css"
import "./styles/channels.css"
import "./styles/memory.css"
import "./styles/screens.css"
import "./styles/app.css"
import { MotionProvider } from "./motion/MotionProvider"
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

const router = createAppRouter(queryClient)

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
