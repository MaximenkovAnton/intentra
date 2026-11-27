import { Link, useNavigate, useSearch } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useProjectEvents, useUserEvents } from "../api/events"
import type { EventStreamStatus } from "../api/events"
import { useIntentList, useMeContext } from "../api/readModels"
import type { IntentFilters } from "../api/readModels"
import { INTENT_STATUSES, STAGE_KINDS } from "../api/types"
import type { IntentStatus, StageKindValue } from "../api/types"
import { canEdit } from "../auth/permissions"
import { IntentCreateDialog } from "../components/IntentCreateDialog"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { formatDuration } from "../i18n/format"
import { Badge, Banner, Button, DataTable, EmptyState, Select, Skeleton } from "../ui/primitives"
import { intentTone } from "../ui/status"

const LIST_LIMIT = 50

type IntentsSearch = {
  project?: string
  status?: IntentStatus
  stage?: StageKindValue
}

type StreamStatusListener = (status: EventStreamStatus) => void

const UserStream = ({ onStatus }: { onStatus: StreamStatusListener }) => {
  const status = useUserEvents()
  useEffect(() => {
    onStatus(status)
  }, [onStatus, status])
  return null
}

const ProjectStream = ({
  projectKey,
  onStatus,
}: {
  projectKey: string
  onStatus: StreamStatusListener
}) => {
  const status = useProjectEvents(projectKey)
  useEffect(() => {
    onStatus(status)
  }, [onStatus, status])
  return null
}

export const IntentsPage = () => {
  const { t, i18n } = useTranslation()
  const search = useSearch({ strict: false }) as IntentsSearch
  const navigate = useNavigate()
  const context = useMeContext()
  const online = useOnline()
  const [status, setStatus] = useState<EventStreamStatus>("connecting")
  const [cursor, setCursor] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)

  const projectKey = search.project ?? null
  const filters: IntentFilters = {
    project: search.project,
    status: search.status,
    stage: search.stage,
    limit: LIST_LIMIT,
    ...(cursor === null ? {} : { cursor }),
  }
  const intents = useIntentList(filters)
  const locale = i18n.resolvedLanguage ?? "ru"

  useEffect(() => {
    setCursor(null)
  }, [search.project, search.status, search.stage])

  const updateFilter = (next: Partial<IntentsSearch>) => {
    void navigate({
      to: "/intents",
      search: {
        project: search.project,
        status: search.status,
        stage: search.stage,
        ...next,
      },
      replace: true,
    })
  }

  const projects = context.data?.projects ?? []
  const isAdmin = context.data?.user.isAdmin === true
  const editableProjects = projects.filter((project) =>
    canEdit(isAdmin ? "admin" : project.role),
  )
  const selectedProject = projects.find((project) => project.key === search.project)
  const createProject =
    selectedProject ??
    (search.project === undefined ? editableProjects[0] : undefined)
  const canCreate =
    createProject !== undefined && canEdit(isAdmin ? "admin" : createProject.role)
  const createProjectKey =
    createProject !== undefined && canCreate ? createProject.key : null

  const items = intents.data?.items ?? []
  const nextCursor = intents.data?.nextCursor ?? null
  const columns = [
    { key: "title", label: t("intents.columns.title") },
    { key: "project", label: t("intents.columns.project"), priority: "secondary" as const },
    { key: "status", label: t("intents.columns.status") },
    { key: "stage", label: t("intents.columns.stage") },
    { key: "active", label: t("intents.columns.active"), priority: "secondary" as const },
    { key: "findings", label: t("intents.columns.findings"), priority: "secondary" as const },
    { key: "open", label: t("intents.columns.open") },
  ]
  const rows = items.map((intent) => ({
    id: intent.id,
    title: intent.title,
    project: intent.project.name,
    status: (
      <Badge tone={intentTone(intent.status)}>{t(`intents.statuses.${intent.status}`)}</Badge>
    ),
    stage:
      intent.stage === null
        ? t("common.notAvailable")
        : t(`intent.build.stageKinds.${intent.stage.kind}`),
    active: formatDuration(intent.elapsedMs, locale),
    findings: intent.findings.open,
    open: (
      <Link to="/intents/$id" params={{ id: intent.id }}>
        {t("intents.columns.open")}
      </Link>
    ),
  }))

  return (
    <section className="p-screen" aria-labelledby="intents-title">
      {projectKey === null ? (
        <UserStream onStatus={setStatus} />
      ) : (
        <ProjectStream projectKey={projectKey} onStatus={setStatus} />
      )}
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1 id="intents-title">{t("intents.title")}</h1>
          {search.project === undefined ? null : (
            <p className="p-screen__meta">{t("intents.subtitle", { key: search.project })}</p>
          )}
        </div>
        <div className="p-screen__actions">
          <Button variant="secondary" onClick={() => void intents.refetch()}>
            {t("intents.refresh")}
          </Button>
          {createProjectKey === null ? null : (
            <Button disabled={!online} onClick={() => setIsCreating(true)}>
              {t("intents.create")}
            </Button>
          )}
        </div>
      </header>
      <LiveStatusBanner stream={status} online={online} />
      {context.isSuccess && createProjectKey === null ? (
        <p className="p-screen__meta">{t("intents.viewerReadOnly")}</p>
      ) : null}
      <div className="p-screen__toolbar">
        <Select
          label={t("intents.filters.project")}
          value={search.project ?? ""}
          onChange={(event) => {
            updateFilter({
              project: event.target.value === "" ? undefined : event.target.value,
            })
          }}
        >
          <option value="">{t("intents.filters.all")}</option>
          {projects.map((project) => (
            <option key={project.key} value={project.key}>
              {project.name}
            </option>
          ))}
        </Select>
        <Select
          label={t("intents.filters.status")}
          value={search.status ?? ""}
          onChange={(event) => {
            const next = INTENT_STATUSES.find((value) => value === event.target.value)
            updateFilter({ status: next })
          }}
        >
          <option value="">{t("intents.filters.all")}</option>
          {INTENT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`intents.statuses.${value}`)}
            </option>
          ))}
        </Select>
        <Select
          label={t("intents.filters.stage")}
          value={search.stage ?? ""}
          onChange={(event) => {
            const next = STAGE_KINDS.find((value) => value === event.target.value)
            updateFilter({ stage: next })
          }}
        >
          <option value="">{t("intents.filters.all")}</option>
          {STAGE_KINDS.map((value) => (
            <option key={value} value={value}>
              {t(`intent.build.stageKinds.${value}`)}
            </option>
          ))}
        </Select>
      </div>
      {intents.isError ? (
        <Banner
          severity="actionError"
          action={
            <Button size="sm" variant="secondary" onClick={() => void intents.refetch()}>
              {t("intents.retry")}
            </Button>
          }
        >
          {t("intents.loadError")}
        </Banner>
      ) : null}
      {intents.isPending ? (
        <section className="p-screen__section" aria-busy="true" aria-label={t("intents.title")}>
          <Skeleton lines={4} />
        </section>
      ) : null}
      {intents.isSuccess ? (
        <section className="p-screen__section" aria-busy={intents.isFetching || undefined}>
          {items.length === 0 ? (
            <EmptyState
              title={t("intents.listEmpty")}
              description={t("intents.empty")}
            />
          ) : (
            <DataTable
              caption={t("intents.tableCaption")}
              columns={columns}
              rows={rows}
              getRowKey={(row) => String(row.id)}
              className="p-screen__stretch"
            />
          )}
          {nextCursor === null ? null : (
            <div className="p-screen__actions">
              <Button variant="secondary" onClick={() => setCursor(nextCursor)}>
                {t("intents.more")}
              </Button>
            </div>
          )}
        </section>
      ) : null}
      {isCreating && createProjectKey !== null ? (
        <IntentCreateDialog projectKey={createProjectKey} onClose={() => setIsCreating(false)} />
      ) : null}
    </section>
  )
}
