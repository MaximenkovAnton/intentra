import type { QueryClient } from "@tanstack/react-query"
import type { createMemoryHistory } from "@tanstack/react-router"
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { isAuthRequiredError } from "./api/errors"
import { meQueryOptions, queryKeys } from "./api/queries"
import { sanitizeReturnTo } from "./auth/returnTo"
import { AuthErrorPage } from "./pages/AuthErrorPage"
import { LandingPage } from "./pages/LandingPage"
import { LoginPage } from "./pages/LoginPage"
import { NotFoundPage } from "./pages/NotFoundPage"
import { RegistrationPage } from "./pages/RegistrationPage"
import { isWorkSegment } from "./pages/workHome"
import type { WorkSearch } from "./pages/workHome"
import type { IntentPanel } from "./pages/intentScreen"
import { parseIntentSearch } from "./pages/intentScreen"
import { PublicLayout } from "./components/PublicLayout"
import { RouteMetadata } from "./components/RouteMetadata"
import { SignedInRedirect } from "./components/SignedInRedirect"

export type RouterContext = { queryClient: QueryClient }

const RoutePendingScreen = () => {
  const { t } = useTranslation()
  return (
    <main className="p-status" aria-busy="true">
      <p role="status">{t("common.loading")}</p>
    </main>
  )
}

const RouteErrorScreen = () => {
  const { t } = useTranslation()
  return (
    <main className="p-status" role="alert">
      {t("errors.boot")}
    </main>
  )
}

const RootLayout = () => (
  <>
    <RouteMetadata />
    <Outlet />
  </>
)

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  pendingComponent: RoutePendingScreen,
  errorComponent: RouteErrorScreen,
})

const publicLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "public",
  component: PublicLayout,
})

const LandingRouteComponent = () => (
  <>
    <SignedInRedirect />
    <LandingPage />
  </>
)

const landingRoute = createRoute({
  getParentRoute: () => publicLayoutRoute,
  path: "/",
  staticData: { titleKey: "titles.landing" },
  component: LandingRouteComponent,
})

const RegistrationRouteComponent = () => (
  <>
    <SignedInRedirect />
    <RegistrationPage />
  </>
)

const registrationRoute = createRoute({
  getParentRoute: () => publicLayoutRoute,
  path: "/register",
  staticData: { titleKey: "titles.register" },
  component: RegistrationRouteComponent,
})

type LoginSearch = { returnTo?: string }

const loginSearch = (search: Record<string, unknown>): LoginSearch => ({
  returnTo: typeof search.returnTo === "string" ? search.returnTo : undefined,
})

const LoginRouteComponent = () => {
  const search = loginRoute.useSearch()
  return (
    <>
      <SignedInRedirect />
      <LoginPage returnTo={search.returnTo} />
    </>
  )
}

const loginRoute = createRoute({
  getParentRoute: () => publicLayoutRoute,
  path: "/login",
  validateSearch: loginSearch,
  staticData: { titleKey: "titles.login" },
  component: LoginRouteComponent,
})

type AuthErrorSearch = { error?: string }

const AuthErrorRouteComponent = () => {
  const search = authErrorRoute.useSearch()
  return <AuthErrorPage errorCode={search.error} />
}

const authErrorRoute = createRoute({
  getParentRoute: () => publicLayoutRoute,
  path: "/auth/error",
  validateSearch: (search: Record<string, unknown>): AuthErrorSearch => ({
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  staticData: { titleKey: "titles.authError" },
  component: AuthErrorRouteComponent,
})

const notFoundRoute = createRoute({
  getParentRoute: () => publicLayoutRoute,
  path: "/$",
  staticData: { titleKey: "titles.notFound" },
  component: NotFoundPage,
})

const inviteRoute = createRoute({
  getParentRoute: () => publicLayoutRoute,
  path: "/invite",
  staticData: { titleKey: "titles.invite" },
  component: lazyRouteComponent(() => import("./pages/InvitePage"), "InvitePage"),
})

const cliRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/cli",
  staticData: { titleKey: "titles.cli" },
  component: lazyRouteComponent(() => import("./pages/CliPage"), "CliPage"),
})

const designRoute = import.meta.env.DEV
  ? createRoute({
      getParentRoute: () => publicLayoutRoute,
      path: "/design",
      component: lazyRouteComponent(
        () => import("./pages/DesignGalleryPage"),
        "DesignGalleryPage",
      ),
    })
  : undefined

const authenticatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authenticated",
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.ensureQueryData(meQueryOptions)
    } catch (error) {
      if (!isAuthRequiredError(error)) {
        if (context.queryClient.getQueryData(queryKeys.me) === undefined) throw error
        return
      }
      throw redirect({
        to: "/login",
        search: { returnTo: sanitizeReturnTo(location.href) },
        replace: true,
      })
    }
  },
  component: lazyRouteComponent(
    () => import("./components/AuthenticatedShell"),
    "AuthenticatedShell",
  ),
  pendingComponent: RoutePendingScreen,
  pendingMs: 0,
  staticData: { titleKey: "titles.projects" },
})

const projectSearch = (search: Record<string, unknown>): { project?: string; workspace?: string } => ({
  project:
    typeof search.project === "string" && search.project.trim() !== ""
      ? search.project.trim()
      : undefined,
  workspace:
    typeof search.workspace === "string" && search.workspace.trim() !== ""
      ? search.workspace.trim()
      : undefined,
})

const workSearch = (search: Record<string, unknown>): WorkSearch => ({
  workspace:
    typeof search.workspace === "string" && search.workspace.trim() !== ""
      ? search.workspace.trim()
      : undefined,
  project:
    typeof search.project === "string" && search.project.trim() !== ""
      ? search.project.trim()
      : undefined,
  segment: isWorkSegment(search.segment) ? search.segment : undefined,
})

const workRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/work",
  validateSearch: workSearch,
  staticData: { titleKey: "titles.work" },
  component: lazyRouteComponent(() => import("./pages/WorkHomePage"), "WorkHomePage"),
})

const legacyWorkSearch = (search: Record<string, unknown>): WorkSearch => {
  const workspace =
    typeof search.workspace === "string" && search.workspace.trim() !== ""
      ? search.workspace.trim()
      : undefined
  const project =
    typeof search.project === "string" && search.project.trim() !== ""
      ? search.project.trim()
      : undefined
  return {
    ...(workspace === undefined ? {} : { workspace }),
    ...(project === undefined ? {} : { project }),
  }
}

const legacyWorkRedirect = (path: "/overview" | "/today" | "/intents") =>
  createRoute({
    getParentRoute: () => authenticatedRoute,
    path,
    validateSearch: legacyWorkSearch,
    beforeLoad: ({ search }) => {
      throw redirect({ to: "/work", search, replace: true })
    },
  })

const overviewRedirectRoute = legacyWorkRedirect("/overview")
const todayRedirectRoute = legacyWorkRedirect("/today")
const intentsRedirectRoute = legacyWorkRedirect("/intents")

const notificationsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/notifications",
  validateSearch: workSearch,
  staticData: { titleKey: "titles.notifications" },
  component: lazyRouteComponent(
    () => import("./pages/NotificationsPage"),
    "NotificationsPage",
  ),
})

type IntentSearch = { q?: string; panel?: IntentPanel; task?: string }

const intentSearch = (search: Record<string, unknown>): IntentSearch => parseIntentSearch(search)

const IntentPanelRoute = lazyRouteComponent(
  () => import("./pages/IntentShellPage"),
  "IntentShellRoute",
)

const intentRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/intents/$id",
  validateSearch: intentSearch,
  staticData: { titleKey: "titles.intent" },
  component: IntentPanelRoute,
})

const intentRedirect = (
  path: "office" | "spec" | "critic" | "plan" | "build" | "execution" | "acceptance" | "memory" | "context" | "evidence",
  to: IntentSearch,
) =>
  createRoute({
    getParentRoute: () => intentRoute,
    path,
    beforeLoad: ({ params }) => {
      throw redirect({ to: "/intents/$id", params: { id: params.id }, search: to, replace: true })
    },
  })

const intentTaskRedirect = createRoute({
  getParentRoute: () => intentRoute,
  path: "tasks/$taskId",
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/intents/$id",
      params: { id: params.id },
      search: { panel: "execution", task: params.taskId },
      replace: true,
    })
  },
})

const projectsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/projects",
  staticData: { titleKey: "titles.projects" },
  component: lazyRouteComponent(() => import("./pages/ProjectsPage"), "ProjectsPage"),
})

const projectRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/projects/$key",
  staticData: { titleKey: "titles.projectOverview" },
  component: lazyRouteComponent(() => import("./pages/ProjectRoutePages"), "ProjectLayoutRoute"),
})

const projectIndexRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "/",
  staticData: { titleKey: "titles.projectOverview" },
  component: lazyRouteComponent(() => import("./pages/ProjectRoutePages"), "ProjectOverviewRoute"),
})

const projectMembersRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "members",
  staticData: { titleKey: "titles.projectMembers" },
  component: lazyRouteComponent(() => import("./pages/ProjectRoutePages"), "ProjectMembersRoute"),
})

const projectSettingsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "settings",
  staticData: { titleKey: "titles.projectSettings" },
  component: lazyRouteComponent(() => import("./pages/ProjectRoutePages"), "ProjectSettingsRoute"),
})

const projectRunnersRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "runners",
  staticData: { titleKey: "titles.projectRunners" },
  component: lazyRouteComponent(() => import("./pages/ProjectRoutePages"), "ProjectRunnersRoute"),
})

const projectIntentsRedirectRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "intents",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/work", search: { project: params.key }, replace: true })
  },
})

const projectMemoryRedirectRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "memory",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/memory", search: { project: params.key }, replace: true })
  },
})

type RunnersSearch = { runner?: string; project?: string; workspace?: string }

const runnersSearch = (search: Record<string, unknown>): RunnersSearch => ({
  runner:
    typeof search.runner === "string" && search.runner.trim() !== "" ? search.runner : undefined,
  project:
    typeof search.project === "string" && search.project.trim() !== ""
      ? search.project.trim()
      : undefined,
  workspace:
    typeof search.workspace === "string" && search.workspace.trim() !== ""
      ? search.workspace.trim()
      : undefined,
})

const runnersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/runners",
  validateSearch: runnersSearch,
  staticData: { titleKey: "titles.runners" },
  component: lazyRouteComponent(() => import("./pages/RunnersPage"), "RunnersPage"),
})

const memoryRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/memory",
  validateSearch: projectSearch,
  staticData: { titleKey: "titles.memory" },
  component: lazyRouteComponent(() => import("./pages/MemorySurfacePage"), "MemorySurfacePage"),
})

const settingsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/settings",
  staticData: { titleKey: "titles.settings" },
  component: lazyRouteComponent(() => import("./pages/SettingsPage"), "SettingsPage"),
})

const agentsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/agents",
  staticData: { titleKey: "titles.agents" },
  component: lazyRouteComponent(() => import("./pages/AgentsPage"), "AgentsPage"),
})

const workspaceSettingsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/workspace",
  staticData: { titleKey: "titles.workspace" },
  component: lazyRouteComponent(
    () => import("./pages/WorkspaceSettingsPage"),
    "WorkspaceSettingsPage",
  ),
})

const notificationChannelsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/settings/notifications",
  staticData: { titleKey: "titles.notificationChannels" },
  component: lazyRouteComponent(
    () => import("./pages/NotificationSettingsPage"),
    "NotificationSettingsPage",
  ),
})

export const routeTree = rootRoute.addChildren([
  publicLayoutRoute.addChildren([
    landingRoute,
    registrationRoute,
    loginRoute,
    authErrorRoute,
    inviteRoute,
    notFoundRoute,
    ...(designRoute === undefined ? [] : [designRoute]),
  ]),
  authenticatedRoute.addChildren([
    overviewRedirectRoute,
    todayRedirectRoute,
    intentsRedirectRoute,
    workRoute,
    notificationsRoute,
    intentRoute.addChildren([
      intentRedirect("office", {}),
      intentRedirect("spec", { panel: "spec" }),
      intentRedirect("critic", { panel: "spec" }),
      intentRedirect("plan", { panel: "plan" }),
      intentRedirect("build", { panel: "execution" }),
      intentRedirect("execution", { panel: "execution" }),
      intentRedirect("acceptance", { panel: "acceptance" }),
      intentRedirect("memory", { panel: "spec" }),
      intentRedirect("context", { panel: "spec" }),
      intentRedirect("evidence", { panel: "acceptance" }),
      intentTaskRedirect,
    ]),
    projectsRoute,
    projectRoute.addChildren([
      projectIndexRoute,
      projectMembersRoute,
      projectSettingsRoute,
      projectRunnersRoute,
      projectIntentsRedirectRoute,
      projectMemoryRedirectRoute,
    ]),
    runnersRoute,
    memoryRoute,
    settingsRoute,
    agentsRoute,
    workspaceSettingsRoute,
    notificationChannelsRoute,
    cliRoute,
  ]),
])

export const createAppRouter = (
  queryClient: QueryClient,
  history?: ReturnType<typeof createMemoryHistory>,
) =>
  createRouter({
    routeTree,
    context: { queryClient },
    ...(history === undefined ? {} : { history }),
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultPendingComponent: RoutePendingScreen,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
    defaultErrorComponent: RouteErrorScreen,
  })

export type AppRouter = ReturnType<typeof createAppRouter>

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter
  }

  interface StaticDataRouteOption {
    titleKey?: string
  }
}
