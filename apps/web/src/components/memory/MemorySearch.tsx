import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { api, unwrapResponse } from "../../api/client"
import { queryKeys } from "../../api/queries"
import { Button, Input, Segmented } from "../../ui/primitives"
import { MemoryResult } from "./MemoryResult"

const DEBOUNCE_MS = 250

const KIND_FILTERS = [
  { value: "", labelKey: "memory.allKinds" },
  { value: "decision", labelKey: "memory.kinds.decision" },
  { value: "rule", labelKey: "memory.kinds.rule" },
  { value: "fact", labelKey: "memory.kinds.fact" },
  { value: "episode", labelKey: "memory.kinds.episode" },
] as const

export type MemorySearchProject = {
  id: string
  name: string
}

export type MemorySearchProps = {
  projectKey?: string
  workspaceKey?: string
  projects?: readonly MemorySearchProject[]
}

export const MemorySearch = ({ projectKey, workspaceKey, projects }: MemorySearchProps) => {
  const { t } = useTranslation()
  const [draft, setDraft] = useState("")
  const [kind, setKind] = useState("")
  const [query, setQuery] = useState("")
  const [debouncedKind, setDebouncedKind] = useState("")

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(draft.trim())
      setDebouncedKind(kind)
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [draft, kind])

  const scope =
    projectKey !== undefined
      ? ({ kind: "project", key: projectKey } as const)
      : workspaceKey !== undefined
        ? ({ kind: "workspace", key: workspaceKey } as const)
        : null

  const result = useQuery({
    queryKey:
      scope === null
        ? (["memory", "search", "idle"] as const)
        : scope.kind === "project"
          ? queryKeys.memorySearch(scope.key, query, debouncedKind)
          : queryKeys.workspaceMemorySearch(scope.key, query, debouncedKind),
    queryFn: () => {
      if (scope === null) return Promise.resolve({ items: [], degraded: false })
      if (scope.kind === "project") {
        return unwrapResponse(
          api.GET("/api/projects/{key}/memory/search", {
            params: {
              path: { key: scope.key },
              query: {
                q: query,
                ...(debouncedKind === "" ? {} : { kind: debouncedKind as never }),
              },
            },
          }),
        )
      }
      return unwrapResponse(
        api.GET("/api/workspaces/{key}/memory/search", {
          params: {
            path: { key: scope.key },
            query: {
              q: query,
              ...(debouncedKind === "" ? {} : { kind: debouncedKind as never }),
            },
          },
        }),
      )
    },
    enabled: query.length > 0 && scope !== null,
  })

  const searching = query.length > 0
  const pending = searching && result.isPending
  const error = searching && result.isError
  const projectNames = new Map((projects ?? []).map((entry) => [entry.id, entry.name]))
  const items = (result.data?.items ?? [])
    .map((hit) => ({
      hit,
      projectName: hit.projectId === undefined ? undefined : projectNames.get(hit.projectId),
    }))
    .sort((left, right) => right.hit.score - left.hit.score)
    .slice(0, 12)

  const refetch = () => {
    void result.refetch()
  }

  return (
    <section className="p-memory-search" aria-labelledby="memory-search-title">
      <h2 id="memory-search-title" className="p-memory__section-title">
        {t("memory.searchTitle")}
      </h2>
      <div className="p-memory-search__controls">
        <Input
          label={t("memory.queryLabel")}
          value={draft}
          maxLength={200}
          placeholder={t("memory.queryPlaceholder")}
          onChange={(event) => setDraft(event.target.value)}
          data-surface-search
        />
        <Segmented
          label={t("memory.kindLabel")}
          value={kind}
          onChange={(next) => setKind(next)}
          options={KIND_FILTERS.map((filter) => ({
            value: filter.value,
            label: t(filter.labelKey),
          }))}
        />
      </div>
      {query.length === 0 ? (
        <p className="p-memory__hint">{t("memory.searchHint")}</p>
      ) : pending ? (
        <p role="status">{t("common.loading")}</p>
      ) : error && items.length === 0 ? (
        <div className="p-memory__error" role="alert">
          <p>{t("memory.loadError")}</p>
          <Button variant="secondary" onClick={refetch}>
            {t("memory.retry")}
          </Button>
        </div>
      ) : (
        <>
          {error ? (
            <p className="p-field__error" role="alert">
              {t("memory.searchPartialError")}
            </p>
          ) : null}
          {items.length === 0 ? (
            <p className="p-memory__muted">{t("memory.empty")}</p>
          ) : (
            <>
              <p className="p-memory__muted">
                {t("memory.resultCount", { count: items.length })}
              </p>
              <ul className="p-memory-results">
                {items.map(({ hit, projectName }) => (
                  <MemoryResult
                    key={`${hit.projectId ?? projectName ?? ""}:${hit.kind}:${hit.id}`}
                    hit={hit}
                    projectName={projectName}
                  />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
