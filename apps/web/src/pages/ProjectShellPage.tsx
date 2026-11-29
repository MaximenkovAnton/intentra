import { Link, Outlet } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { isForbiddenError } from "../api/errors"
import { useProject } from "../api/queries"
import { useMeContext } from "../api/readModels"
import type { ProjectAccess } from "../auth/permissions"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { Badge, Banner, Button, EmptyState, Skeleton } from "../ui/primitives"

export const useProjectContext = (projectKey: string) => {
  const query = useMeContext()
  const project = query.data?.projects.find((item) => item.key === projectKey) ?? null
  const access: ProjectAccess | null = project?.role ?? null
  return { query, project, access }
}

const ProjectTabs = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()

  return (
    <nav className="p-tabs__list" aria-label={t("projects.tabsLabel")}>
      <Link
        className="p-tabs__tab"
        activeProps={{ "aria-current": "page" }}
        activeOptions={{ exact: true }}
        to="/projects/$key"
        params={{ key: projectKey }}
      >
        {t("projects.tabs.overview")}
      </Link>
      <Link
        className="p-tabs__tab"
        activeProps={{ "aria-current": "page" }}
        to="/projects/$key/members"
        params={{ key: projectKey }}
      >
        {t("projects.tabs.members")}
      </Link>
      <Link
        className="p-tabs__tab"
        activeProps={{ "aria-current": "page" }}
        to="/projects/$key/settings"
        params={{ key: projectKey }}
      >
        {t("projects.tabs.settings")}
      </Link>
      <Link
        className="p-tabs__tab"
        activeProps={{ "aria-current": "page" }}
        to="/projects/$key/runners"
        params={{ key: projectKey }}
      >
        {t("projects.tabs.runners")}
      </Link>
    </nav>
  )
}

export const ProjectShellPage = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()
  const project = useProject(projectKey)
  const context = useProjectContext(projectKey)
  const stream = useShellStream()
  const online = useOnline()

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

  return (
    <div className="p-screen">
      <LiveStatusBanner stream={stream} online={online} />
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1>{project.data.name}</h1>
          <div className="p-screen__inline">
            <p className="p-screen__meta">{project.data.key}</p>
            {roleLabel === null ? null : <Badge tone="info">{roleLabel}</Badge>}
          </div>
        </div>
      </header>
      <ProjectTabs projectKey={projectKey} />
      <Outlet />
    </div>
  )
}
