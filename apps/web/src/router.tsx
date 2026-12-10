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
import { STAGE_KINDS } from "./api/types"
import type { StageKindValue } from "./api/types"
import { sanitizeReturnTo } from "./auth/returnTo"
import { AuthErrorPage } from "./pages/AuthErrorPage"
import { LandingPage } from "./pages/LandingPage"
import { LoginPage } from "./pages/LoginPage"
import { NotFoundPage } from "./pages/NotFoundPage"
import { RegistrationPage } from "./pages/RegistrationPage"
import { groupsParam, parseGroups } from "./pages/intentList"
import type { IntentsSearch } from "./pages/intentList"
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

type ProjectSearch = { project?: string }

const projectSearch = (search: Record<string, unknown>): ProjectSearch => ({
  project:
    typeof search.project === "string" && search.project.trim() !== ""
      ? search.project.trim()
      : undefined,
})

const intentsSearch = (search: Record<string, unknown>): IntentsSearch => ({
  q: typeof search.q === "string" && search.q.trim() !== "" ? search.q.trim() : undefined,
  status: groupsParam(parseGroups(search.status)),
  project:
    typeof search.project === "string" && search.project !== "" ? search.project : undefined,
  stage:
    typeof search.stage === "string" && (STAGE_KINDS as readonly string[]).includes(search.stage)
      ? (search.stage as StageKindValue)
      : undefined,
  author:
    typeof search.author === "string" &&
    search.author.trim() !== "" &&
    search.author.trim() !== "me"
      ? search.author.trim()
      : undefined,
})

const todayRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/today",
  validateSearch: projectSearch,
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/overview",
      search: search.project === undefined ? {} : { project: search.project },
      replace: true,
    })
  },
})

const workRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/work",
  validateSearch: projectSearch,
  staticData: { titleKey: "titles.work" },
  component: lazyRouteComponent(() => import("./pages/OverviewPage"), "OverviewPage"),
})

const notificationsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/notifications",
  staticData: { titleKey: "titles.notifications" },
  component: lazyRouteComponent(
    () => import("./pages/NotificationsPage"),
    "NotificationsPage",
  ),
})

const intentsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/intents",
  validateSearch: intentsSearch,
  staticData: { titleKey: "titles.intents" },
  component: lazyRouteComponent(() => import("./pages/IntentsPage"), "IntentsPage"),
})

const intentRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/intents/$id",
  staticData: { titleKey: "titles.intent" },
  component: lazyRouteComponent(() => import("./pages/IntentRoutePages"), "IntentLayoutRoute"),
})

const intentIndexRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "/",
  component: lazyRouteComponent(() => import("./pages/IntentRoutePages"), "IntentIndexRoute"),
})

const intentContextRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "context",
  staticData: { titleKey: "titles.intentContext" },
  component: lazyRouteComponent(() => import("./pages/IntentRoutePages"), "IntentContextRoute"),
})

const intentExecutionRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "execution",
  staticData: { titleKey: "titles.intentExecution" },
  component: lazyRouteComponent(() => import("./pages/IntentRoutePages"), "IntentExecutionRoute"),
})

const intentAcceptanceRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "acceptance",
  staticData: { titleKey: "titles.intentAcceptance" },
  component: lazyRouteComponent(() => import("./pages/IntentRoutePages"), "IntentAcceptanceRoute"),
})

const intentOfficeRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/intents/$id/office",
  staticData: { titleKey: "titles.intentOffice" },
  component: lazyRouteComponent(() => import("./pages/IntentOfficePage"), "IntentOfficeRoute"),
})

const intentSpecRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "spec",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/intents/$id/execution", params: { id: params.id }, replace: true })
  },
})

const intentCriticRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "critic",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/intents/$id/execution", params: { id: params.id }, replace: true })
  },
})

const intentPlanRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "plan",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/intents/$id/execution", params: { id: params.id }, replace: true })
  },
})

const intentBuildRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "build",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/intents/$id/execution", params: { id: params.id }, replace: true })
  },
})

const intentMemoryRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "memory",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/intents/$id/context", params: { id: params.id }, replace: true })
  },
})

const intentEvidenceRoute = createRoute({
  getParentRoute: () => intentRoute,
  path: "evidence",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/intents/$id/acceptance", params: { id: params.id }, replace: true })
  },
})

const intentTaskRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/intents/$id/tasks/$taskId",
  staticData: { titleKey: "titles.intentTask" },
  component: lazyRouteComponent(() => import("./pages/IntentRoutePages"), "IntentTaskRoute"),
})

const overviewRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/overview",
  validateSearch: projectSearch,
  staticData: { titleKey: "titles.overview" },
  component: lazyRouteComponent(() => import("./pages/OverviewPage"), "OverviewPage"),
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
    throw redirect({ to: "/intents", search: { project: params.key }, replace: true })
  },
})

const projectMemoryRedirectRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "memory",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/memory", search: { project: params.key }, replace: true })
  },
})

type RunnersSearch = { runner?: string }

const runnersSearch = (search: Record<string, unknown>): RunnersSearch => ({
  runner:
    typeof search.runner === "string" && search.runner.trim() !== "" ? search.runner : undefined,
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
    notFoundRoute,
    ...(designRoute === undefined ? [] : [designRoute]),
  ]),
  authenticatedRoute.addChildren([
    overviewRoute,
    todayRoute,
    workRoute,
    notificationsRoute,
    intentsRoute,
    intentRoute.addChildren([
      intentIndexRoute,
      intentSpecRoute,
      intentCriticRoute,
      intentPlanRoute,
      intentBuildRoute,
      intentMemoryRoute,
      intentEvidenceRoute,
      intentContextRoute,
      intentExecutionRoute,
      intentAcceptanceRoute,
    ]),
    intentOfficeRoute,
    intentTaskRoute,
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
    notificationChannelsRoute,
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
