import { Link } from "@tanstack/react-router"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { useMeContext } from "../api/readModels"
import type { MeContextProject } from "../api/types"
import { canManage } from "../auth/permissions"
import { CreateProjectSheet } from "../components/projects/CreateProjectSheet"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import type { Tone } from "../ui/status"
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Input,
  Segmented,
  Skeleton,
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
  const { t } = useTranslation()
  const context = useMeContext()
  const online = useOnline()
  const [isCreating, setIsCreating] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<ProjectFilter>("all")
  const searchId = useId()
  const projects = context.data?.projects ?? []
  const owner = canManage(context.data?.activeWorkspace?.role ?? null)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const visibleProjects = projects.filter(
    (project) =>
      matchesFilter(filter, project) &&
      (normalizedQuery === "" ||
        project.name.toLocaleLowerCase().includes(normalizedQuery) ||
        project.key.toLocaleLowerCase().includes(normalizedQuery)),
  )

  return (
    <div className="p-screen">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1>{t("projects.title")}</h1>
          <p className="p-screen__meta">{t("projects.subtitle")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Button variant="secondary" onClick={() => void context.refetch()}>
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
        />
        <Segmented
          label={t("projects.filters.label")}
          value={filter}
          onChange={(next) => {
            if (next === "all" || next === "withRunner" || next === "withoutRunner" || next === "openIntents") {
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
            <Button variant="secondary" size="sm" onClick={() => void context.refetch()}>
              {t("projects.retry")}
            </Button>
          }
        >
          {t("projects.loadError")}
        </Banner>
      ) : null}
      {context.data !== undefined ? (
        projects.length === 0 ? (
          <EmptyState title={t("projects.empty")} description={t("projects.subtitle")} />
        ) : visibleProjects.length === 0 ? (
          <EmptyState
            title={t("projects.filters.empty")}
            description={t("projects.filters.emptyHint")}
          />
        ) : (
          <div className="p-screen__cards">
            {visibleProjects.map((project) => (
              <Card
                key={project.key}
                title={
                  <Link to="/projects/$key" params={{ key: project.key }}>
                    {project.name}
                  </Link>
                }
              >
                <div className="p-screen__rows">
                  <p className="p-screen__meta">
                    {t("projects.meta", {
                      members: project.counts.members,
                      runners: project.counts.runners,
                    })}
                  </p>
                  <div className="p-screen__inline">
                    <Badge tone={roleTone(project.role)}>
                      {t(`projects.members.roles.${project.role}`)}
                    </Badge>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}
      {isCreating ? (
        <CreateProjectSheet
          open
          onClose={() => {
            setIsCreating(false)
          }}
        />
      ) : null}
    </div>
  )
}
