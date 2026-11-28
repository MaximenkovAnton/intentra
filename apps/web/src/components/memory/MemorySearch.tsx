import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useMemorySearch } from "../../api/queries"
import { Input, Select } from "../../ui/primitives"
import { MemoryResult } from "./MemoryResult"

const DEBOUNCE_MS = 250

const KINDS = [
  "claim",
  "decision",
  "intent",
  "spec",
  "ac",
  "escalation",
  "episode",
  "finding",
  "trap",
  "capability",
] as const

export type MemorySearchProps = {
  projectKey: string
}

export const MemorySearch = ({ projectKey }: MemorySearchProps) => {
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

  const search = useMemorySearch(projectKey, query, debouncedKind)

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
        />
        <Select label={t("memory.kindLabel")} value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">{t("memory.allKinds")}</option>
          {KINDS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      </div>
      {query.length === 0 ? (
        <p className="p-memory__hint">{t("memory.searchHint")}</p>
      ) : search.isPending ? (
        <p role="status">{t("common.loading")}</p>
      ) : search.isError ? (
        <p className="p-field__error" role="alert">
          {t("memory.loadError")}
        </p>
      ) : (
        <>
          {search.data.items.length === 0 ? (
            <p className="p-memory__muted">{t("memory.empty")}</p>
          ) : (
            <>
              <p className="p-memory__muted">
                {t("memory.resultCount", { count: search.data.items.length })}
              </p>
              <ul className="p-memory-results">
                {search.data.items.map((hit) => (
                  <MemoryResult key={`${hit.kind}:${hit.id}`} hit={hit} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
