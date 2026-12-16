import { useQueryClient } from "@tanstack/react-query"
import type { UseQueryResult } from "@tanstack/react-query"
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router"
import { createContext, useContext } from "react"
import { useTranslation } from "react-i18next"
import type { Project, RunnerSummaryList } from "../api/types"
import { isForbiddenError } from "../api/errors"
import { useProject } from "../api/queries"
import { useMeContext, useProjectRunners } from "../api/readModels"
import type { ProjectAccess } from "../auth/permissions"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { formatDateTime } from "../i18n/format"
import { formatRelativeTime } from "../i18n/time"
import { Badge, Banner, Button, EmptyState, Segmented, Skeleton, StatusDot } from "../ui/primitives"

export const useProjectContext = (projectKey: string) => {
  const query = useMeContext()
  const project = query.data?.projects.find((item) => item.key === projectKey) ?? null
  const access: ProjectAccess | null = project?.role ?? null
  return { query, project, access }
}

const ProjectRunnersContext = createContext<UseQueryResult<RunnerSummaryList> | null>(null)

export const useProjectRunnersQuery = (): UseQueryResult<RunnerSummaryList> => {
  const value = useContext(ProjectRunnersContext)
  if (value === null) {
    throw new Error("useProjectRunnersQuery must be used inside ProjectShellPage")
  }
  return value
}

type ProjectTab = "overview" | "members" | "settings" | "runners"

const projectTabOf = (pathname: string): ProjectTab => {
  if (pathname.endsWith("/members")) return "members"
  if (pathname.endsWith("/settings")) return "settings"
  if (pathname.endsWith("/runners")) return "runners"
  return "overview"
}

const ProjectTabs = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <Segmented
      label={t("projects.tabsLabel")}
      value={projectTabOf(location.pathname)}
      onChange={(next) => {
        if (next === "overview") {
          void navigate({ to: "/projects/$key", params: { key: projectKey } })
        } else if (next === "members") {
          void navigate({ to: "/projects/$key/members", params: { key: projectKey } })
        } else if (next === "settings") {
          void navigate({ to: "/projects/$key/settings", params: { key: projectKey } })
        } else if (next === "runners") {
          void navigate({ to: "/projects/$key/runners", params: { key: projectKey } })
        }
      }}
      options={[
        { value: "overview", label: t("projects.tabs.overview") },
        { value: "members", label: t("projects.tabs.members") },
        { value: "settings", label: t("projects.tabs.settings") },
        { value: "runners", label: t("projects.tabs.runners") },
      ]}
    />
  )
}

export const ProjectShellPage = ({ projectKey }: { projectKey: string }) => {
  const { t, i18n } = useTranslation()
  const project = useProject(projectKey)
  const context = useProjectContext(projectKey)
  const projectRunners = useProjectRunners(projectKey)
  const queryClient = useQueryClient()
  const stream = useShellStream()
  const online = useOnline()
  const now = new Date()

  if (project.isPending) {
    return (
      <div className="p-screen" aria-busy="true">
        <Skeleton lines={2} />
        <Skeleton lines={4} />
      </div>
    )
  }

  if (project.isError && isForbiddenError(project.error)) {
    return (
      <div className="p-screen">
        <LiveStatusBanner stream={stream} online={online} />
        <h1>{projectKey}</h1>
        <EmptyState
          title={t("projects.noAccess")}
          description={t("projects.noAccessHint")}
          action={
            <Link className="p-button p-button--secondary p-button--md" to="/projects">
              {t("projects.backToProjects")}
            </Link>
          }
        />
      </div>
    )
  }

  if (project.isError || context.query.isError) {
    const retry = () => {
      void project.refetch()
      void context.query.refetch()
    }
    return (
      <div className="p-screen">
        <LiveStatusBanner stream={stream} online={online} />
        <h1>{projectKey}</h1>
        <Banner
          severity="actionError"
          action={
            <Button variant="secondary" size="sm" onClick={retry}>
              {t("projects.retry")}
            </Button>
          }
        >
          {t("projects.loadError")}
        </Banner>
      </div>
    )
  }

  const roleLabel =
    context.access === null ? null : t(`projects.members.roles.${context.access}`)
  const healthTone = (state: Project["health"]["state"]): "success" | "info" | "warning" => {
    if (state === "ready") return "success"
    if (state === "building") return "info"
    return "warning"
  }
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["projects"] })
    void queryClient.invalidateQueries({ queryKey: ["me"] })
    void queryClient.invalidateQueries({ queryKey: ["intents"] })
  }

  return (
    <div className="p-screen">
      <LiveStatusBanner stream={stream} online={online} />
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1>{project.data.name}</h1>
          <div className="p-screen__inline">
            <span className="p-screen__meta">
              {t("projects.columns.repository")}: {project.data.key}
            </span>
            <span className="p-screen__meta">
              {t("projects.columns.branch")}: {project.data.defaultBranch}
            </span>
            <span className="p-screen__meta">
              {t("projects.columns.lastActivity")}:{" "}
              <time
                dateTime={project.data.lastActivityAt}
                title={formatDateTime(project.data.lastActivityAt, i18n.language)}
              >
                {formatRelativeTime(project.data.lastActivityAt, now, i18n.language)}
              </time>
            </span>
            <span className="p-screen__inline">
              <StatusDot tone={healthTone(project.data.health.state)} />
              <span>{t(`projects.health.${project.data.health.state}`)}</span>
            </span>
            {roleLabel === null ? null : <Badge tone="info">{roleLabel}</Badge>}
          </div>
        </div>
        <div className="p-screen__toolbar">
          <Link
            className="p-button p-button--secondary p-button--sm"
            to="/projects/$key/runners"
            params={{ key: projectKey }}
          >
            {t("projects.openRunner")}
          </Link>
          {context.access === "owner" ? (
            <Link
              className="p-button p-button--secondary p-button--sm"
              to="/projects/$key/settings"
              params={{ key: projectKey }}
            >
              {t("projects.settingsLink")}
            </Link>
          ) : null}
          <Button size="sm" variant="secondary" onClick={refresh}>
            {t("projects.refresh")}
          </Button>
        </div>
      </header>
      <ProjectTabs projectKey={projectKey} />
      <ProjectRunnersContext.Provider value={projectRunners}>
        <Outlet />
      </ProjectRunnersContext.Provider>
    </div>
  )
}
