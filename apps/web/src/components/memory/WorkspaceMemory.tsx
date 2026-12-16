import { useEffect, useState } from "react"
import { useQueries } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { api, unwrapResponse } from "../../api/client"
import { queryKeys, useMemoryHealth } from "../../api/queries"
import type { Project } from "../../api/types"
import { announce } from "../shell/LiveRegions"
import { Banner, Button, Listbox, Skeleton } from "../../ui/primitives"
import { ClaimList, DecisionList } from "./ClaimList"
import { FreshnessLegend } from "./FreshnessLegend"
import { MemorySearch } from "./MemorySearch"
import { useOnline } from "./useOnline"

const STATUS_FILTERS = ["fresh", "stale", "contradicted", "unverified"] as const
const SERVICES = ["falkordb", "qdrant", "ollama"] as const

export type WorkspaceMemoryProps = {
  projects: readonly Project[]
  readOnly?: boolean
}

export const WorkspaceMemory = ({ projects, readOnly = false }: WorkspaceMemoryProps) => {
  const { t } = useTranslation()
  const online = useOnline()
  const [status, setStatus] = useState("")
  const health = useMemoryHealth()
  const bundles = useQueries({
    queries: projects.map((project) => ({
      queryKey: queryKeys.memoryBundle(project.key, status),
      networkMode: "always" as const,
      queryFn: () =>
        unwrapResponse(
          api.GET("/api/projects/{key}/memory/bundle", {
            params: {
              path: { key: project.key },
              query: status === "" ? {} : { status: status as never },
            },
          }),
        ),
    })),
  })

  useEffect(() => {
    if (!online) announce("connectivity", t("memory.offline"))
  }, [online, t])

  const refresh = (): void => {
    for (const bundle of bundles) void bundle.refetch()
    void health.refetch()
  }

  const healthData = health.data
  const downServices =
    healthData === undefined
      ? []
      : SERVICES.filter(
          (service) => !(healthData.services.find((item) => item.service === service)?.ok ?? true),
        )
  const pending = bundles.some((bundle) => bundle.isPending)
  const failed = bundles.some((bundle) => bundle.isError)
  const hasData = bundles.some((bundle) => bundle.data !== undefined)
  const claims = bundles
    .flatMap((bundle) => bundle.data?.claims ?? [])
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
  const decisions = bundles.flatMap((bundle) => bundle.data?.decisions ?? [])
  const projectNames = Object.fromEntries(projects.map((project) => [project.id, project.name]))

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
      {readOnly ? <p className="p-memory__readonly">{t("memory.readOnly")}</p> : null}

      {projects.length === 0 ? (
        <p className="p-memory__muted">{t("memory.scope.empty")}</p>
      ) : (
        <div className="p-memory__layout">
          <div className="p-memory__main">
            <MemorySearch
              projects={projects.map((project) => ({ key: project.key, name: project.name }))}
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
              {pending && !hasData ? (
                <div role="status" className="p-memory__loading">
                  <span className="p-memory__muted">{t("common.loading")}</span>
                  <Skeleton lines={3} />
                </div>
              ) : null}
              {failed ? (
                <div className="p-memory__error" role="alert">
                  <p>{t("memory.loadError")}</p>
                  <Button variant="secondary" onClick={refresh}>
                    {t("memory.retry")}
                  </Button>
                </div>
              ) : null}
              {hasData ? <ClaimList claims={claims} projectNames={projectNames} /> : null}
              {decisions.length > 0 ? (
                <section aria-labelledby="memory-decisions-title" className="p-memory-decisions-section">
                  <h2 id="memory-decisions-title" className="p-memory__section-title">
                    {t("memory.decisionsTitle")}
                  </h2>
                  <DecisionList decisions={decisions} />
                </section>
              ) : null}
            </section>
          </div>
          <aside className="p-memory__aside">
            <FreshnessLegend />
          </aside>
        </div>
      )}
    </div>
  )
}
