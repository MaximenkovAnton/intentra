import { useLocation, useNavigate, useSearch as useRouteSearch } from "@tanstack/react-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError } from "../api/errors"
import { useWork } from "../api/readModels"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { useRouteWorkspace } from "../components/shell/useRouteWorkspace"
import { AttentionCard } from "../components/work/AttentionCard"
import { AttentionSummary } from "../components/work/AttentionSummary"
import { Composer } from "../components/work/Composer"
import { FilterBar } from "../components/work/FilterBar"
import { IntentRow } from "../components/work/IntentRow"
import { QueueStrip } from "../components/work/QueueStrip"
import { SystemHealth } from "../components/work/SystemHealth"
import { WorkHeader } from "../components/work/WorkHeader"
import { canEdit } from "../auth/permissions"
import { useMediaQuery } from "../hooks/useMediaQuery"
import { PlusIcon } from "../ui/icons"
import { Banner } from "../ui/primitives/Banner"
import { Button } from "../ui/primitives/Button"
import { CountBadge } from "../ui/primitives/CountBadge"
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
  const [attentionExpanded, setAttentionExpanded] = useState(false)
  const projectFallback = useRef<string | null>(null)
  const isDesktop = useMediaQuery("(min-width: 1200px)")

  const workspaceKey = route.workspace?.key ?? null
  const workspaceName = route.workspace?.name ?? ""
  const project = typeof search.project === "string" ? search.project : undefined
  const segment = segmentOf(search.segment)
  const work = useWork(workspaceKey, project, segment)

  const role = work.data?.workspace.role ?? route.workspace?.role ?? null
  const editable = canEdit(role)
  const owner = role === "owner"
  const projects =
    work.data?.projects ??
    (route.context?.projects.map(({ id, key, name }) => ({ id, key, name })) ?? [])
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
  const loaded = work.data

  const attentionContent =
    loaded === undefined ? null : (
      <>
        <div className="p-work__rail-head">
          <h2 id="work-attention-title" className="p-work__rail-title">
            {t("work.attention.title")}
          </h2>
          <CountBadge count={attention.length} />
        </div>
        {attention.length === 0 ? (
          <p className="p-work__meta">{t("work.attention.quiet")}</p>
        ) : (
          <>
            <AttentionSummary
              attention={attention}
              workspaceName={workspaceName || loaded.workspace.name}
              expanded={attentionExpanded}
              onToggle={() => {
                setAttentionExpanded(true)
              }}
            />
            <div className="p-work__attention">
              {attention.map((card) => (
                <AttentionCard
                  key={card.id}
                  card={card}
                  workspaceName={workspaceName || loaded.workspace.name}
                />
              ))}
            </div>
          </>
        )}
      </>
    )

  const mainContent =
    loaded === undefined ? null : (
      <div className="p-work__main">
        <FilterBar
          segments={loaded.segments}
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
        {intents.length === 0 ? (
          <EmptyState
            title={query.trim() === "" ? t("work.list.emptyTitle") : t("work.list.noMatch")}
            description={query.trim() === "" ? t("work.list.emptyText") : ""}
            action={
              query.trim() === "" && editable ? (
                <Button size="sm" icon={<PlusIcon />} onClick={focusComposer}>
                  {t("work.list.emptyAction")}
                </Button>
              ) : undefined
            }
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
    )

  const queueContent =
    loaded === undefined ? null : <QueueStrip queue={loaded.queue} visible={owner} />

  const healthContent =
    loaded === undefined ? null : (
      <SystemHealth
        health={loaded.health}
        generatedAt={loaded.generatedAt}
        onRefresh={() => {
          void work.refetch()
        }}
      />
    )

  const workGrid = loaded === undefined ? null : (
    <div
      className="p-work__grid"
      key={workspaceKey ?? "none"}
      data-attention-expanded={attentionExpanded ? "true" : undefined}
    >
      {isDesktop ? (
        <>
          {mainContent}
          <aside
            className="p-work__rail"
            aria-labelledby="work-attention-title"
            data-attention-expanded={attentionExpanded ? "true" : undefined}
          >
            {attentionContent}
            {queueContent}
            {healthContent}
          </aside>
        </>
      ) : (
        <>
          <section
            className="p-work__attention-section"
            aria-labelledby="work-attention-title"
            data-attention-expanded={attentionExpanded ? "true" : undefined}
          >
            {attentionContent}
          </section>
          {mainContent}
          {queueContent}
          {healthContent}
        </>
      )}
    </div>
  )

  return (
    <div className="p-screen p-work">
      <LiveStatusBanner stream={stream} online={online} />
      <WorkHeader
        workspace={
          work.data?.workspace ??
          (route.workspace === null
            ? null
            : { ...route.workspace, reservedInteractiveShare: 0 })
        }
        status={status}
        projectFilterLabel={projectFilterLabel}
        canCreate={editable}
        onCreate={focusComposer}
      />
      {workspaceKey === null ? null : (
        <Composer
          workspaceKey={workspaceKey}
          workspaceName={workspaceName}
          projects={projects}
          offline={!online}
          readOnly={!editable}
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
      {loaded === undefined
        ? work.isPending
          ? (
              <section className="p-work__loading" aria-busy="true" aria-label={t("work.list.loading")}>
                <Skeleton lines={6} />
              </section>
            )
          : null
        : workGrid}
    </div>
  )
}
