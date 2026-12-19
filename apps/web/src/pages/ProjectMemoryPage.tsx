import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  useMemoryBundle,
  useMemoryGraph,
  useMemoryHealth,
  useProject,
} from "../api/queries"
import { useMyProjectRole } from "../api/readModels"
import { ClaimList, DecisionList } from "../components/memory/ClaimList"
import { FreshnessLegend } from "../components/memory/FreshnessLegend"
import { MemoryGraph } from "../components/memory/MemoryGraph"
import { MemorySearch } from "../components/memory/MemorySearch"
import { SourceSetEditor } from "../components/memory/SourceSetEditor"
import { StudyPanel } from "../components/memory/StudyPanel"
import { useOnline } from "../components/memory/useOnline"
import { announce } from "../components/shell/LiveRegions"
import { Banner, Button, Listbox, Skeleton } from "../ui/primitives"

const STATUS_FILTERS = ["fresh", "stale", "contradicted", "unverified"] as const
const SERVICES = ["falkordb", "qdrant", "ollama"] as const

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

      <div className="p-memory__layout">
        <div className="p-memory__main">
          <MemorySearch projectKey={projectKey} />

          <StudyPanel projectKey={projectKey} role={role} />

          <SourceSetEditor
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
        <aside className="p-memory__aside">
          <FreshnessLegend />
        </aside>
      </div>
    </div>
  )
}
