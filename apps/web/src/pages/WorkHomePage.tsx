import { useLocation, useNavigate, useSearch as useRouteSearch } from "@tanstack/react-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError } from "../api/errors"
import { useWork } from "../api/readModels"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { useRouteWorkspace } from "../components/shell/useRouteWorkspace"
import { AttentionCard } from "../components/work/AttentionCard"
import { Composer } from "../components/work/Composer"
import { FilterBar } from "../components/work/FilterBar"
import { IntentRow } from "../components/work/IntentRow"
import { QueueStrip } from "../components/work/QueueStrip"
import { SystemHealth } from "../components/work/SystemHealth"
import { WorkHeader } from "../components/work/WorkHeader"
import { canEdit } from "../auth/permissions"
import { Banner } from "../ui/primitives/Banner"
import { Button } from "../ui/primitives/Button"
import { EmptyState } from "../ui/primitives/EmptyState"
import { Skeleton } from "../ui/primitives/Skeleton"
import { headerStatus, resolveWorkSearch, segmentOf } from "./workHome"
import type { WorkSearch } from "./workHome"

let pendingComposerFocus = false

export const WorkHomePage = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const search = useRouteSearch({ strict: false }) as WorkSearch
  const route = useRouteWorkspace()
  const online = useOnline()
  const stream = useShellStream()
  const [query, setQuery] = useState("")
  const projectFallback = useRef<string | null>(null)

  const workspaceKey = route.workspace?.key ?? null
  const workspaceName = route.workspace?.name ?? ""
  const project = typeof search.project === "string" ? search.project : undefined
  const segment = segmentOf(search.segment)
  const work = useWork(workspaceKey, project, segment)

  const role = work.data?.workspace.role ?? null
  const editable = canEdit(role)
  const owner = role === "owner"
  const projects = work.data?.projects ?? []
  const status = work.data === undefined ? null : headerStatus(work.data)
  const projectFilterLabel =
    project === undefined
      ? t("work.filter.all")
      : (projects.find((entry) => entry.key === project)?.name ?? project)

  useEffect(() => {
    if (route.context === undefined || workspaceKey === null) return
    const firstReadFailedOnProject =
      project !== undefined &&
      work.data === undefined &&
      work.isError &&
      work.error instanceof ApiRequestError &&
      (work.error.status === 400 || work.error.status === 403 || work.error.status === 404) &&
      projectFallback.current !== project
    const resolution = resolveWorkSearch({
      search: { workspace: search.workspace, project: search.project, segment: search.segment },
      workspaceKey,
      contextProjectKeys: route.context.projects.map((entry) => entry.key),
      workProjectKeys: work.data?.projects.map((entry) => entry.key),
      firstReadFailedOnProject,
    })
    if (resolution === null) return
    if (firstReadFailedOnProject) projectFallback.current = project
    void navigate({ to: "/work", search: resolution, hash: true, replace: true })
  }, [
    navigate,
    project,
    route.context,
    search.segment,
    search.workspace,
    segment,
    work.data,
    work.error,
    work.isError,
    workspaceKey,
  ])

  useEffect(() => {
    if (location.hash !== "create") return
    if (workspaceKey === null || search.workspace !== workspaceKey) return
    const field = document.getElementById("work-composer-statement")
    if (field === null) return
    pendingComposerFocus = true
    field.focus()
    void navigate({
      to: "/work",
      search: {
        ...(workspaceKey === null ? {} : { workspace: workspaceKey }),
        ...(search.project === undefined ? {} : { project: search.project }),
        ...(search.segment === undefined ? {} : { segment: search.segment }),
      },
      hash: "",
      replace: true,
    })
  }, [
    editable,
    location.hash,
    navigate,
    search.project,
    search.segment,
    search.workspace,
    workspaceKey,
  ])

  useEffect(() => {
    if (!pendingComposerFocus) return
    const field = document.getElementById("work-composer-statement")
    if (field === null) return
    field.focus()
    if (location.hash === "") pendingComposerFocus = false
  })

  const focusComposer = () => {
    document.getElementById("work-composer-statement")?.focus()
  }

  const intents = useMemo(() => {
    const items = work.data?.intents.items ?? []
    const needle = query.trim().toLowerCase()
    return needle === "" ? items : items.filter((intent) => intent.title.toLowerCase().includes(needle))
  }, [query, work.data])

  const failed = work.isError && work.data === undefined
  const stale = work.isError && work.data !== undefined
  const attention = work.data?.attention ?? []

  return (
    <div className="p-screen p-work">
      <LiveStatusBanner stream={stream} online={online} />
      <WorkHeader
        workspace={work.data?.workspace ?? (route.workspace === null ? null : {
          ...route.workspace,
          projectCount: projects.length,
          reservedInteractiveShare: 0,
        })}
        status={status}
        projectFilterLabel={projectFilterLabel}
        canCreate={editable}
        onCreate={focusComposer}
      />
      {workspaceKey === null || !editable ? null : (
        <Composer
          workspaceKey={workspaceKey}
          workspaceName={workspaceName}
          projects={projects}
          offline={!online}
        />
      )}
      {failed ? (
        <Banner
          severity="actionError"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void work.refetch()
              }}
            >
              {t("work.list.retry")}
            </Button>
          }
        >
          {t("work.list.error")}
        </Banner>
      ) : null}
      {stale ? <Banner severity="warning">{t("work.list.stale")}</Banner> : null}
      {work.data === undefined ? (
        work.isPending ? (
          <section className="p-work__loading" aria-busy="true" aria-label={t("work.list.loading")}>
            <Skeleton lines={6} />
          </section>
        ) : null
      ) : (
        <div className="p-work__grid">
          <div className="p-work__main">
            <FilterBar
              segments={work.data.segments}
              segment={segment}
              project={project}
              projects={projects}
              query={query}
              onQueryChange={setQuery}
              onSegmentChange={(next) => {
                void navigate({
                  to: "/work",
                  search: {
                    ...(search.workspace === undefined ? {} : { workspace: search.workspace }),
                    ...(project === undefined ? {} : { project }),
                    ...(next === "all" ? {} : { segment: next }),
                  },
                  replace: true,
                })
              }}
              onProjectChange={(next) => {
                void navigate({
                  to: "/work",
                  search: {
                    ...(search.workspace === undefined ? {} : { workspace: search.workspace }),
                    ...(next === undefined ? {} : { project: next }),
                    ...(segment === "all" ? {} : { segment }),
                  },
                  replace: true,
                })
              }}
            />
            {!editable ? <p className="p-work__meta">{t("work.list.viewer")}</p> : null}
            {intents.length === 0 ? (
              <EmptyState
                title={query.trim() === "" ? t("work.list.emptyTitle") : t("work.list.noMatch")}
                description={query.trim() === "" ? t("work.list.emptyText") : ""}
              />
            ) : (
              <div className="p-work__rows">
                {intents.map((intent) => (
                  <IntentRow
                    key={intent.id}
                    intent={intent}
                    editable={editable}
                    attention={attention}
                  />
                ))}
              </div>
            )}
          </div>
          <aside className="p-work__rail" aria-labelledby="work-attention-title">
            <div className="p-work__rail-head">
              <h2 id="work-attention-title" className="p-work__rail-title">
                {t("work.attention.title")}
              </h2>
              <span className="p-work__count">{attention.length}</span>
            </div>
            <div className="p-work__attention">
              {attention.length === 0 ? (
                <p className="p-work__meta">{t("work.attention.quiet")}</p>
              ) : (
                attention.map((card) => <AttentionCard key={card.id} card={card} />)
              )}
            </div>
            <QueueStrip queue={work.data.queue} visible={owner} />
            <SystemHealth
              health={work.data.health}
              generatedAt={work.data.generatedAt}
              onRefresh={() => {
                void work.refetch()
              }}
            />
          </aside>
        </div>
      )}
    </div>
  )
}
