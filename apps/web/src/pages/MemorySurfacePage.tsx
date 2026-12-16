import { Link, useSearch } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useProject, useProjects } from "../api/queries"
import type { Project } from "../api/types"
import { useRouteWorkspace } from "../components/shell/useRouteWorkspace"
import { WorkspaceMemory } from "../components/memory/WorkspaceMemory"
import { Banner, Breadcrumbs, Button } from "../ui/primitives"
import { ProjectMemoryPage } from "./ProjectMemoryPage"

const searchFor = (workspaceKey: string | undefined, projectKey: string) =>
  workspaceKey === undefined
    ? { project: projectKey }
    : { workspace: workspaceKey, project: projectKey }

const searchForAll = (workspaceKey: string | undefined) =>
  workspaceKey === undefined ? {} : { workspace: workspaceKey }

type MemoryScope = {
  workspaceKey: string
  workspaceName: string
  projects: readonly Project[]
}

type ScopeRowProps = MemoryScope & {
  activeProjectKey?: string
}

const ScopeRow = ({ workspaceKey, projects, activeProjectKey }: ScopeRowProps) => {
  const { t } = useTranslation()
  const allSelected = activeProjectKey === undefined

  return (
    <nav className="p-screen__toolbar" aria-label={t("memory.scope.label")}>
      <div className="p-screen__actions">
        <Link
          className={[
            "p-project-chip",
            allSelected ? "p-project-chip--selected" : undefined,
          ]
            .filter(Boolean)
            .join(" ")}
          to="/memory"
          search={searchForAll(workspaceKey)}
          aria-current={allSelected ? "page" : undefined}
        >
          {t("memory.scope.all")}
        </Link>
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
  scope?: MemoryScope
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
        {scope === undefined ? null : (
          <p className="p-screen__meta">
            {t("memory.eyebrow", { name: scope.workspaceName })}
          </p>
        )}
        <h1 id="memory-title">{t("memory.title")}</h1>
        <p className="page__subtitle">{t("memory.subtitle")}</p>
      </header>
      {scope === undefined ? null : <ScopeRow {...scope} activeProjectKey={project} />}
      <ProjectMemoryPage projectKey={project} />
    </section>
  )
}

export const MemorySurfacePage = () => {
  const { t } = useTranslation()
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
  const scope: MemoryScope | undefined =
    workspace === null
      ? undefined
      : {
          workspaceKey: workspace.key,
          workspaceName: workspace.name,
          projects: scopedProjects,
        }

  const scopedProject =
    workspace === null
      ? undefined
      : scopedProjects.find((entry) => entry.key === search.project)

  if (scopedProject !== undefined) {
    return <ProjectMemorySurface project={scopedProject.key} scope={scope} />
  }

  return (
    <section className="page" aria-labelledby="memory-title">
      <header>
        {scope === undefined ? null : (
          <p className="p-screen__meta">{t("memory.eyebrow", { name: scope.workspaceName })}</p>
        )}
        <h1 id="memory-title">{t("memory.title")}</h1>
        <p className="page__subtitle">{t("memory.subtitle")}</p>
      </header>
      {scope === undefined ? null : <ScopeRow {...scope} />}
      {projectsQuery.isPending ? (
        <p role="status">{t("common.loading")}</p>
      ) : null}
      {projectsQuery.isError && projectsQuery.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
      {projectsQuery.status === "error" && projectsQuery.data === undefined ? (
        <div className="p-memory__error" role="alert">
          <p>{t("memory.loadError")}</p>
          <Button variant="secondary" onClick={() => void projectsQuery.refetch()}>
            {t("memory.retry")}
          </Button>
        </div>
      ) : null}
      {workspace === null && projectsQuery.data !== undefined ? (
        <p role="status">{t("common.loading")}</p>
      ) : null}
      {workspace !== null && projectsQuery.data !== undefined ? (
        <WorkspaceMemory
          workspaceKey={workspace.key}
          projects={scopedProjects}
          readOnly={workspace.role === "viewer"}
        />
      ) : null}
    </section>
  )
}
