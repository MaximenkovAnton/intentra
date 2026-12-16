import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { SourcePathSchema } from "@intentra/contracts"
import { useApiErrorMessage } from "../api/errorMessages"
import {
  useMemoryBundle,
  useMemoryGraph,
  useMemoryHealth,
  useMyProjectRole,
  useProject,
  useProjectSources,
  useStudyOverview,
  useUpdateProjectSources,
} from "../api/queries"
import type { ProjectSources, StudyOverview } from "../api/types"
import type { ProjectAccess } from "../auth/permissions"
import { canEdit } from "../auth/permissions"
import { ClaimList, DecisionList } from "../components/memory/ClaimList"
import { MemoryGraph } from "../components/memory/MemoryGraph"
import { MemorySearch } from "../components/memory/MemorySearch"
import { useOnline } from "../components/memory/useOnline"
import { announce } from "../components/shell/LiveRegions"
import { Banner, Button, Input, Listbox, Skeleton } from "../ui/primitives"
import { stageLabelKey } from "./intentWorkflow"

const STATUS_FILTERS = ["fresh", "stale", "contradicted", "unverified"] as const
const SERVICES = ["falkordb", "qdrant", "ollama"] as const

const toDraft = (sources: ProjectSources): ProjectSources => ({
  mode: sources.mode,
  paths: [...sources.paths],
})

const sameSources = (left: ProjectSources, right: ProjectSources): boolean =>
  left.mode === right.mode &&
  left.paths.length === right.paths.length &&
  left.paths.every((path, index) => path === right.paths[index])

const studyStateKeys = {
  none: "memory.study.states.none",
  waiting_runner: "memory.study.states.waiting_runner",
  researching: "memory.study.states.researching",
  reviewing: "memory.study.states.reviewing",
  awaiting_acceptance: "memory.study.states.awaiting_acceptance",
  accepted: "memory.study.states.accepted",
  rejected: "memory.study.states.rejected",
  failed: "memory.study.states.failed",
} as const satisfies Record<StudyOverview["run"]["state"], string>

const ProjectSourcesSection = ({
  projectKey,
  role,
  repoUrl,
}: {
  projectKey: string
  role: ProjectAccess | null
  repoUrl: string | null
}) => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  const sources = useProjectSources(projectKey)
  const update = useUpdateProjectSources()
  const [draft, setDraft] = useState<ProjectSources | null>(null)
  const [path, setPath] = useState("")
  const [pathError, setPathError] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (sources.data !== undefined) setDraft(toDraft(sources.data))
  }, [sources.data])

  const current = draft ?? (sources.data === undefined ? null : toDraft(sources.data))
  const editable = canEdit(role) && repoUrl !== null
  const dirty =
    current !== null && sources.data !== undefined && !sameSources(current, toDraft(sources.data))

  const save = (paths: string[] | null): void => {
    update.mutate(
      { key: projectKey, paths },
      {
        onSuccess: (data) => {
          setDraft(toDraft(data))
          setPathError(undefined)
        },
      },
    )
  }

  const addPath = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const parsed = SourcePathSchema.safeParse(path)
    if (!parsed.success) {
      setPathError(t("memory.sources.invalidPath"))
      return
    }
    const value = parsed.data.replace(/\/+$/, "")
    const paths = current?.mode === "paths" ? current.paths : []
    setDraft({ mode: "paths", paths: [...new Set([...paths, value])].sort() })
    setPath("")
    setPathError(undefined)
  }

  const removePath = (value: string): void => {
    const paths = (current?.paths ?? []).filter((item) => item !== value)
    setDraft({ mode: paths.length === 0 ? "empty" : "paths", paths })
  }

  const modeLabel = ((): string => {
    if (current === null) return ""
    switch (current.mode) {
      case "whole":
        return t("memory.sources.whole")
      case "empty":
        return t("memory.sources.empty")
      case "paths":
        return t("memory.sources.selected", { count: current.paths.length })
    }
  })()

  return (
    <section className="p-memory-sources" aria-labelledby="memory-sources-title">
      <header className="p-memory__section-header">
        <h2 id="memory-sources-title" className="p-memory__section-title">
          {t("memory.sourcesTitle")}
        </h2>
        {current === null ? null : <span className="p-memory__muted">{modeLabel}</span>}
      </header>
      {sources.isPending ? (
        <div role="status" className="p-memory__loading">
          <span className="p-memory__muted">{t("common.loading")}</span>
          <Skeleton lines={2} />
        </div>
      ) : null}
      {sources.isError ? (
        <div className="p-memory__error" role="alert">
          <p>{t("memory.sources.loadError")}</p>
          <Button variant="secondary" onClick={() => void sources.refetch()}>
            {t("memory.sources.retry")}
          </Button>
        </div>
      ) : null}
      {current !== null && current.mode === "paths" ? (
        <ul className="p-memory-sources__list">
          {current.paths.map((item) => (
            <li key={item} className="p-memory-sources__item">
              <code>{item}</code>
              {editable ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`${t("memory.sources.remove")} ${item}`}
                  onClick={() => removePath(item)}
                >
                  {t("memory.sources.remove")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit(role) && repoUrl === null ? (
        <p className="p-memory__hint">{t("memory.sources.noRepository")}</p>
      ) : null}
      {current !== null && editable ? (
        <>
          <form className="p-memory-sources__form" onSubmit={addPath}>
            <Input
              label={t("memory.sources.pathLabel")}
              placeholder={t("memory.sources.pathPlaceholder")}
              value={path}
              error={pathError}
              onChange={(event) => {
                setPath(event.target.value)
                setPathError(undefined)
              }}
            />
            <Button type="submit" variant="secondary">
              {t("memory.sources.add")}
            </Button>
          </form>
          <div className="p-memory-sources__actions">
            <Button
              type="button"
              onClick={() => save(current?.mode === "whole" ? null : (current?.paths ?? []))}
              disabled={!dirty || update.isPending}
            >
              {t("memory.sources.save")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => save(null)}
              disabled={update.isPending || current?.mode === "whole"}
            >
              {t("memory.sources.useWhole")}
            </Button>
          </div>
        </>
      ) : null}
      {update.isError ? <Banner severity="actionError">{apiErrorMessage(update.error)}</Banner> : null}
    </section>
  )
}

const ProjectStudySection = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()
  const study = useStudyOverview(projectKey)
  const run = study.data?.run

  return (
    <section className="p-memory-study" aria-labelledby="memory-study-title">
      <h2 id="memory-study-title" className="p-memory__section-title">
        {t("memory.study.title")}
      </h2>
      {study.isPending ? (
        <div role="status" className="p-memory__loading">
          <span className="p-memory__muted">{t("memory.study.loading")}</span>
          <Skeleton lines={2} />
        </div>
      ) : null}
      {study.isError ? (
        <div className="p-memory__error" role="alert">
          <p>{t("memory.study.loadError")}</p>
          <Button variant="secondary" onClick={() => void study.refetch()}>
            {t("memory.study.retry")}
          </Button>
        </div>
      ) : null}
      {run !== undefined ? (
        <>
          <p className="p-memory__muted" role="status">
            {t(studyStateKeys[run.state])}
          </p>
          {run.stage !== null ? (
            <p className="p-memory__muted">
              {t("memory.study.stage", {
                stage: t(stageLabelKey(run.stage.kind)),
                status: t(`intent.build.stageStatuses.${run.stage.status}`),
              })}
            </p>
          ) : null}
          {run.state === "failed" && run.reason !== null ? (
            <p className="p-memory__hint" role="alert">
              {t("memory.study.failedReason", { reason: run.reason })}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

export const ProjectMemoryPage = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()
  const online = useOnline()
  const role = useMyProjectRole(projectKey)
  const project = useProject(projectKey)
  const [status, setStatus] = useState("")
  const bundle = useMemoryBundle(projectKey, status)
  const graph = useMemoryGraph(projectKey)
  const health = useMemoryHealth()

  useEffect(() => {
    if (!online) announce("connectivity", t("memory.offline"))
  }, [online, t])

  const refresh = (): void => {
    void bundle.refetch()
    void graph.refetch()
    void health.refetch()
  }

  const healthData = health.data
  const downServices =
    healthData === undefined
      ? []
      : SERVICES.filter((service) => !(healthData.services.find((item) => item.service === service)?.ok ?? true))

  return (
    <div className="p-memory">
      {healthData !== undefined && healthData.degraded ? (
        <Banner severity="warning">
          {t("memory.degraded", {
            services: downServices.map((service) => t(`memory.service.${service}`)).join(", "),
          })}
        </Banner>
      ) : null}
      {!online ? (
        <Banner
          severity="info"
          action={
            <Button variant="secondary" size="sm" onClick={refresh}>
              {t("memory.refresh")}
            </Button>
          }
        >
          {t("memory.offline")}
        </Banner>
      ) : null}
      {role === "viewer" ? <p className="p-memory__readonly">{t("memory.readOnly")}</p> : null}

      <MemorySearch projectKey={projectKey} />

      <ProjectStudySection projectKey={projectKey} />

      <ProjectSourcesSection
        projectKey={projectKey}
        role={role}
        repoUrl={project.data?.repoUrl ?? null}
      />

      <section className="p-memory-claims-section" aria-labelledby="memory-claims-title">
        <header className="p-memory__section-header">
          <h2 id="memory-claims-title" className="p-memory__section-title">
            {t("memory.claimsTitle")}
          </h2>
          <Listbox
            label={t("memory.freshnessLabel")}
            value={status}
            onValueChange={setStatus}
            options={[
              { value: "", label: t("memory.allFreshness") },
              ...STATUS_FILTERS.map((value) => ({
                value,
                label: t(`memory.statuses.${value}`),
              })),
            ]}
          />
        </header>
        {bundle.isPending ? (
          <div role="status" className="p-memory__loading">
            <span className="p-memory__muted">{t("common.loading")}</span>
            <Skeleton lines={3} />
          </div>
        ) : null}
        {bundle.isError ? (
          <div className="p-memory__error" role="alert">
            <p>{t("memory.loadError")}</p>
            <Button variant="secondary" onClick={() => void bundle.refetch()}>
              {t("memory.retry")}
            </Button>
          </div>
        ) : null}
        {bundle.data === undefined ? null : <ClaimList claims={bundle.data.claims} />}
        {bundle.data !== undefined && bundle.data.decisions.length > 0 ? (
          <section aria-labelledby="memory-decisions-title" className="p-memory-decisions-section">
            <h2 id="memory-decisions-title" className="p-memory__section-title">
              {t("memory.decisionsTitle")}
            </h2>
            <DecisionList decisions={bundle.data.decisions} />
          </section>
        ) : null}
      </section>

      <section className="p-memory-graph-section" aria-labelledby="memory-graph-title">
        <h2 id="memory-graph-title" className="p-memory__section-title">
          {t("memory.graph.title")}
        </h2>
        {graph.isPending ? (
          <div role="status" className="p-memory__loading">
            <span className="p-memory__muted">{t("common.loading")}</span>
            <Skeleton lines={2} />
          </div>
        ) : null}
        {graph.isError ? (
          <div className="p-memory__error" role="alert">
            <p>{t("memory.graphError")}</p>
            <Button variant="secondary" onClick={() => void graph.refetch()}>
              {t("memory.retry")}
            </Button>
          </div>
        ) : null}
        {graph.data === undefined ? null : (
          <MemoryGraph nodes={graph.data.nodes} edges={graph.data.edges} />
        )}
      </section>
    </div>
  )
}
