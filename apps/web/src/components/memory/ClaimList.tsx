import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { Claim, Decision } from "../../api/types"
import { IntentRow } from "../intent/IntentRow"
import { Badge, Button, EmptyState } from "../../ui/primitives"
import { claimTone } from "../../ui/status"
import { ClaimDetailSheet } from "./ClaimDetailSheet"

const formatClaimDate = (value: string, locale: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date)
}

export type ClaimListProps = {
  claims: readonly Claim[]
  projectNames?: Readonly<Record<string, string>>
}

export const ClaimList = ({ claims, projectNames }: ClaimListProps) => {
  const { t, i18n } = useTranslation()
  const [selected, setSelected] = useState<Claim | null>(null)

  if (claims.length === 0) {
    return <EmptyState title={t("memory.emptyTitle")} description={t("memory.emptyText")} />
  }

  return (
    <>
      <div className="p-intent-row-list">
        {claims.map((claim) => {
          const projectName = projectNames?.[claim.projectId]
          const sourceLabel =
            claim.codeRef === null ? t("memory.sourceMissing") : claim.codeRef.path
          const source =
            claim.codeRef !== null && claim.intentId !== null ? (
              <Link to="/intents/$id" params={{ id: claim.intentId }}>
                {sourceLabel}
              </Link>
            ) : (
              sourceLabel
            )
          return (
            <IntentRow
              key={claim.id}
              title={claim.key}
              subtitle={
                <span className="p-memory-claim__summary">
                  <span className="p-memory-claim__statement">{claim.statement}</span>
                  <span className="p-memory-claim__meta">
                    <time dateTime={claim.createdAt}>
                      {formatClaimDate(claim.createdAt, i18n.language)}
                    </time>
                    {projectName === undefined ? null : (
                      <span className="p-memory-claim__project">{projectName}</span>
                    )}
                    <span className="p-memory-claim__badges">
                      <Badge tone={claimTone(claim.status)}>
                        {t(`memory.statuses.${claim.status}`)}
                      </Badge>
                      {claim.status === "contradicted" ? (
                        <Badge tone="danger">{t("memory.conflict")}</Badge>
                      ) : null}
                    </span>
                  </span>
                  <span className="p-memory-claim__source">{source}</span>
                </span>
              }
              actions={
                <Button variant="ghost" size="sm" onClick={() => setSelected(claim)}>
                  {t("memory.why")}
                </Button>
              }
              hasChildren={false}
            />
          )
        })}
      </div>
      <ClaimDetailSheet
        claim={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      />
    </>
  )
}

export type DecisionListProps = {
  decisions: readonly Decision[]
}

export const DecisionList = ({ decisions }: DecisionListProps) => {
  const { t } = useTranslation()

  if (decisions.length === 0) return null

  return (
    <ul className="p-memory-decisions">
      {decisions.map((decision) => (
        <li key={decision.id} className="p-memory-decision">
          <p className="p-memory-decision__question">{decision.question}</p>
          <p className="p-memory-decision__answer">{decision.answer}</p>
          <Badge tone={decision.status === "accepted" ? "success" : "neutral"}>
            {t(`memory.decisionStatuses.${decision.status}`, { defaultValue: decision.status })}
          </Badge>
        </li>
      ))}
    </ul>
  )
}
