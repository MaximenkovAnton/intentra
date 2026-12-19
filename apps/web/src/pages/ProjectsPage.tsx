import { Link, useNavigate } from "@tanstack/react-router"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { useProjects } from "../api/queries"
import { useMeContext } from "../api/readModels"
import type { MeContextProject, Project } from "../api/types"
import { canManage } from "../auth/permissions"
import { formatDateTime } from "../i18n/format"
import { formatRelativeTime } from "../i18n/time"
import { CreateProjectSheet } from "../components/projects/CreateProjectSheet"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import type { Tone } from "../ui/status"
import {
  Badge,
  Banner,
  Button,
  DataTable,
  EmptyState,
  Input,
  Segmented,
  Skeleton,
  StatusDot,
} from "../ui/primitives"

type ProjectFilter = "all" | "withRunner" | "withoutRunner" | "openIntents"

const FILTERS: readonly ProjectFilter[] = [
  "all",
  "withRunner",
  "withoutRunner",
  "openIntents",
]

const roleTone = (role: MeContextProject["role"]): Tone => {
  switch (role) {
    case "owner":
      return "info"
    default:
      return "neutral"
  }
}

const healthTone = (state: MeContextProject["health"]["state"]): Tone => {
  switch (state) {
    case "ready":
      return "success"
    case "building":
      return "info"
    case "attention":
    case "runner_offline":
    case "missing_runner":
      return "warning"
  }
}

const repositoryLabel = (repoUrl: string | null | undefined): string | null => {
  if (repoUrl === null || repoUrl === undefined) return null
  const value = repoUrl.trim()
  if (value === "") return null
  let path: string
  try {
    path = new URL(value).pathname
  } catch {
    const scp = value.match(/^[^@\s]+@[^:\s]+:(.+)$/)
    if (scp === null) return null
    path = scp[1] ?? ""
  }
  const label = path
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "")
  return label === "" ? null : label
}

const matchesFilter = (filter: ProjectFilter, project: MeContextProject): boolean => {
  switch (filter) {
    case "all":
      return true
    case "withRunner":
      return project.counts.runners > 0
    case "withoutRunner":
      return project.counts.runners === 0
    case "openIntents":
      return project.counts.openIntents > 0
  }
}

export const ProjectsPage = () => {
  const { t, i18n } = useTranslation()
  const context = useMeContext()
  const projectsQuery = useProjects()
  const navigate = useNavigate()
  const online = useOnline()
  const now = new Date()
  const [isCreating, setIsCreating] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<ProjectFilter>("all")
  const searchId = useId()
  const projects = context.data?.projects ?? []
  const workspace = context.data?.activeWorkspace ?? null
  const owner = canManage(workspace?.role ?? null)
  const projectDetails = new Map(
    (projectsQuery.data?.items ?? []).map((project) => [project.key, project]),
  )
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const visibleProjects = projects.filter(
    (project) =>
      matchesFilter(filter, project) &&
      (normalizedQuery === "" ||
        project.name.toLocaleLowerCase().includes(normalizedQuery) ||
        project.key.toLocaleLowerCase().includes(normalizedQuery)),
  )

  const refresh = () => {
    void context.refetch()
    void projectsQuery.refetch()
  }

  const openCreatedProject = (created: Project) => {
    setIsCreating(false)
    void navigate({ to: "/projects/$key", params: { key: created.key } })
  }

  return (
    <div className="p-screen">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          {workspace === null ? null : (
            <p className="p-screen__meta">{t("projects.eyebrow", { name: workspace.name })}</p>
          )}
          <h1>{t("projects.title")}</h1>
          <p className="p-screen__meta">{t("projects.purpose")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Button variant="secondary" onClick={refresh}>
            {t("projects.refresh")}
          </Button>
          {owner ? (
            <Button
              onClick={() => {
                setIsCreating(true)
              }}
            >
              {t("projects.create")}
            </Button>
          ) : null}
        </div>
      </header>
      <LiveStatusBanner online={online} />
      <div className="p-screen__inline">
        <Input
          id={searchId}
          label={t("projects.search.label")}
          placeholder={t("projects.search.placeholder")}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          data-surface-search
        />
        <Segmented
          label={t("projects.filters.label")}
          value={filter}
          onChange={(next) => {
            if (
              next === "all" ||
              next === "withRunner" ||
              next === "withoutRunner" ||
              next === "openIntents"
            ) {
              setFilter(next)
            }
          }}
          options={FILTERS.map((value) => ({
            value,
            label: t(`projects.filters.${value}`),
          }))}
        />
      </div>
      {context.isError && context.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
      {context.isPending ? (
        <div className="p-screen__cards" aria-busy="true">
          <Skeleton lines={3} />
          <Skeleton lines={3} />
          <Skeleton lines={3} />
        </div>
      ) : null}
      {context.isError && context.data === undefined ? (
        <Banner
          severity="actionError"
          action={
            <Button variant="secondary" size="sm" onClick={refresh}>
              {t("projects.retry")}
            </Button>
          }
        >
          {t("projects.loadError")}
        </Banner>
      ) : null}
      {context.data !== undefined ? (
        projects.length === 0 ? (
          <EmptyState
            title={t("projects.empty")}
            description={owner ? t("projects.emptyOwnerHint") : t("projects.emptyReadOnly")}
            action={
              owner ? (
                <Button
                  onClick={() => {
                    setIsCreating(true)
                  }}
                >
                  {t("projects.create")}
                </Button>
              ) : undefined
            }
          />
        ) : visibleProjects.length === 0 ? (
          <EmptyState
            title={t("projects.filters.empty")}
            description={t("projects.filters.emptyHint")}
          />
        ) : (
          <DataTable
            caption={t("projects.tableCaption")}
            columns={[
              { key: "project", label: t("projects.columns.project") },
              { key: "repository", label: t("projects.columns.repository") },
              { key: "branch", label: t("projects.columns.branch") },
              { key: "runner", label: t("projects.columns.runner") },
              { key: "openIntents", label: t("projects.columns.openIntents") },
              { key: "lastActivity", label: t("projects.columns.lastActivity") },
              { key: "role", label: t("projects.columns.role") },
              { key: "health", label: t("projects.columns.health") },
            ]}
            rows={visibleProjects.map((project) => {
              const detail = projectDetails.get(project.key)
              const health = project.health.state
              return {
                id: project.id,
                project: (
                  <span className="p-screen__inline">
                    <Link to="/projects/$key" params={{ key: project.key }}>
                      {project.name}
                    </Link>
                    <Badge tone="neutral">{project.key}</Badge>
                  </span>
                ),
                repository: repositoryLabel(detail?.repoUrl) ?? t("projects.repoMissing"),
                branch: detail?.defaultBranch ?? t("common.notAvailable"),
                runner:
                  project.counts.runners === 0
                    ? t("projects.runnerNone")
                    : t("projects.runnerCount", { count: project.counts.runners }),
                openIntents: project.counts.openIntents,
                lastActivity: (
                  <time dateTime={project.lastActivityAt} title={formatDateTime(project.lastActivityAt, i18n.language)}>
                    {formatRelativeTime(project.lastActivityAt, now, i18n.language)}
                  </time>
                ),
                role: (
                  <Badge tone={roleTone(project.role)}>
                    {t(`projects.members.roles.${project.role}`)}
                  </Badge>
                ),
                health: (
                  <span className="p-screen__inline">
                    <StatusDot tone={healthTone(health)} />
                    <span>{t(`projects.health.${health}`)}</span>
                  </span>
                ),
              }
            })}
            getRowKey={(row) => String(row.id)}
          />
        )
      ) : null}
      {isCreating ? (
        <CreateProjectSheet
          open
          onClose={() => {
            setIsCreating(false)
          }}
          onCreated={openCreatedProject}
        />
      ) : null}
    </div>
  )
}
