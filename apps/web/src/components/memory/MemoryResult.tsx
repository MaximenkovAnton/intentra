import { useState } from "react"
import { useTranslation } from "react-i18next"
import { readMemoryHitMeta } from "../../api/results"
import type { MemoryHit } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Badge } from "../../ui/primitives"
import { claimTone } from "../../ui/status"
import { memoryKindKey } from "./memoryKind"

export type MemoryResultProps = {
  hit: MemoryHit
  projectName?: string
}

export const MemoryResult = ({ hit, projectName }: MemoryResultProps) => {
  const { t, i18n } = useTranslation()
  const meta = readMemoryHitMeta(hit)
  const freshness = hit.kind === "claim" || hit.kind === "fact" ? meta.status : null
  const [open, setOpen] = useState(false)

  return (
    <li className="p-memory-result list__item--stacked">
      <span className="p-memory-result__badges">
        <Badge tone="memory">{t(memoryKindKey(hit.kind))}</Badge>
        {freshness === null ? null : (
          <Badge tone={claimTone(freshness)}>
            {t(`memory.statuses.${freshness}`, { defaultValue: freshness })}
          </Badge>
        )}
      </span>
      <p className="p-memory-result__text">{hit.text}</p>
      <div className="p-memory-result__meta">
        {meta.createdAt === null ? null : (
          <time dateTime={meta.createdAt}>{formatDateTime(meta.createdAt, i18n.language)}</time>
        )}
        {projectName === undefined ? null : (
          <span className="p-memory-result__project">{projectName}</span>
        )}
        {meta.path === null ? null : <span className="p-memory-result__source">{meta.path}</span>}
        <button
          type="button"
          className="p-memory-result__why"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          {t("memory.why")}
        </button>
      </div>
      {open ? (
        <div className="p-memory-result__details">
          {freshness === null ? null : (
            <p>
              {t("memory.status")}: {t(`memory.statuses.${freshness}`, { defaultValue: freshness })}
            </p>
          )}
          {meta.verifiedAt === null ? null : (
            <p>
              {t("memory.claim.verifiedAt")}: {formatDateTime(meta.verifiedAt, i18n.language)}
            </p>
          )}
          {meta.path === null ? null : (
            <p>
              {t("memory.graph.source")}: {meta.path}
            </p>
          )}
        </div>
      ) : null}
    </li>
  )
}
