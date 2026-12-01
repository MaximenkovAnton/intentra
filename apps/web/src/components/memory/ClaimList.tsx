import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { Claim, Decision } from "../../api/types"
import { IntentRow } from "../intent/IntentRow"
import { Badge, Button, EmptyState } from "../../ui/primitives"
import { claimTone } from "../../ui/status"
import { ClaimDetailSheet } from "./ClaimDetailSheet"

export type ClaimListProps = {
  claims: readonly Claim[]
}

export const ClaimList = ({ claims }: ClaimListProps) => {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<Claim | null>(null)

  if (claims.length === 0) {
    return <EmptyState title={t("memory.emptyTitle")} description={t("memory.emptyText")} />
  }

  return (
    <>
      <div className="p-intent-row-list">
        {claims.map((claim) => (
          <IntentRow
            key={claim.id}
            title={claim.key}
            subtitle={
              <span className="p-memory-claim__summary">
                <span className="p-memory-claim__statement">{claim.statement}</span>
                <span className="p-memory-claim__badges">
                  <Badge tone={claimTone(claim.status)}>{t(`memory.statuses.${claim.status}`)}</Badge>
                  {claim.status === "contradicted" ? (
                    <Badge tone="danger">{t("memory.conflict")}</Badge>
                  ) : null}
                </span>
                <span className="p-memory-claim__source">
                  {claim.codeRef === null ? t("memory.sourceMissing") : claim.codeRef.path}
                </span>
              </span>
            }
            actions={
              <Button variant="ghost" size="sm" onClick={() => setSelected(claim)}>
                {t("memory.why")}
              </Button>
            }
            hasChildren={false}
          />
        ))}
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
