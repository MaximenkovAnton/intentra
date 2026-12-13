import { Link, useSearch } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useProject, useProjects } from "../api/queries"
import type { Project } from "../api/types"
import { useRouteWorkspace } from "../components/shell/useRouteWorkspace"
import { IntentRow } from "../components/intent/IntentRow"
import { Banner, Breadcrumbs } from "../ui/primitives"
import { ProjectMemoryPage } from "./ProjectMemoryPage"

const searchFor = (workspaceKey: string | undefined, projectKey: string) =>
  workspaceKey === undefined
    ? { project: projectKey }
    : { workspace: workspaceKey, project: projectKey }

type ScopeRowProps = {
  workspaceKey: string
  workspaceName: string
  projects: readonly Project[]
  activeProjectKey?: string
}

const ScopeRow = ({ workspaceKey, workspaceName, projects, activeProjectKey }: ScopeRowProps) => {
  const { t } = useTranslation()

  return (
    <nav className="p-screen__toolbar" aria-label={t("memory.scope.label")}>
      <p className="p-screen__meta">
        {t("memory.scope.workspace", { name: workspaceName })}
      </p>
      <div className="p-screen__actions">
        {projects.map((entry) => (
          <Link
            key={entry.id}
            className={[
              "p-project-chip",
              entry.key === activeProjectKey ? "p-project-chip--selected" : undefined,
            ]
              .filter(Boolean)
              .join(" ")}
            to="/memory"
            search={searchFor(workspaceKey, entry.key)}
            aria-current={entry.key === activeProjectKey ? "page" : undefined}
          >
            {entry.key}
          </Link>
        ))}
      </div>
    </nav>
  )
}

type ProjectMemorySurfaceProps = {
  project: string
  scope?: Omit<ScopeRowProps, "activeProjectKey">
}

const ProjectMemorySurface = ({ project, scope }: ProjectMemorySurfaceProps) => {
  const { t } = useTranslation()
  const projectQuery = useProject(project)
  const projectName = projectQuery.data?.name ?? project

  return (
    <section className="page" aria-labelledby="memory-title">
      <Breadcrumbs
        label={t("memory.breadcrumbs.label")}
        items={[{ label: t("memory.title"), href: "/memory" }, { label: projectName }]}
      />
      <header>
        <h1 id="memory-title">{t("memory.title")}</h1>
        <p className="page__subtitle">{t("memorySurface.subtitle")}</p>
      </header>
      {scope === undefined ? null : <ScopeRow {...scope} activeProjectKey={project} />}
      <ProjectMemoryPage projectKey={project} />
    </section>
  )
}

export const MemorySurfacePage = () => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  const search = useSearch({ strict: false }) as { project?: string; workspace?: string }
  const route = useRouteWorkspace()
  const projectsQuery = useProjects()
  const workspace = route.workspace
  const workspaceKey = workspace?.key
  const items = projectsQuery.data?.items ?? []
  const scopedProjects =
    workspaceKey === undefined
      ? items
      : items.filter((entry) => entry.workspaceKey === workspaceKey)
  const scope =
    workspace === null
      ? undefined
      : {
          workspaceKey: workspace.key,
          workspaceName: workspace.name,
          projects: scopedProjects,
        }

  if (search.project !== undefined) {
    return <ProjectMemorySurface project={search.project} scope={scope} />
  }

  return (
    <section className="page" aria-labelledby="memory-title">
      <header>
        <h1 id="memory-title">{t("memory.title")}</h1>
        <p className="page__subtitle">{t("memory.subtitle")}</p>
      </header>
      {scope === undefined ? null : <ScopeRow {...scope} />}
      {projectsQuery.status === "pending" ? <p role="status">{t("common.loading")}</p> : null}
      {projectsQuery.isError && projectsQuery.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
      {projectsQuery.status === "error" && projectsQuery.data === undefined ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(projectsQuery.error)}
        </p>
      ) : null}
      {projectsQuery.data !== undefined ? (
        scopedProjects.length === 0 ? (
          <p className="muted">
            {workspaceKey === undefined
              ? t("memory.chooseProject")
              : t("memory.scope.empty")}
          </p>
        ) : (
          <>
            <p className="hint">{t("memory.chooseProject")}</p>
            <div className="p-intent-row-list">
              {scopedProjects.map((entry) => (
                <IntentRow
                  key={entry.id}
                  title={entry.name}
                  subtitle={entry.key}
                  titleLink={
                    <Link
                      className="p-intent-row__title"
                      to="/memory"
                      search={searchFor(workspaceKey, entry.key)}
                    >
                      {entry.name}
                    </Link>
                  }
                  hasChildren={false}
                />
              ))}
            </div>
          </>
        )
      ) : null}
    </section>
  )
}
