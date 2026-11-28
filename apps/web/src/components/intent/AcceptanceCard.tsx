import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useAcceptIntent } from "../../api/queries"
import type { Evidence, SpecBundle } from "../../api/types"
import { acceptanceView } from "../../pages/intentWorkspace"
import { Button } from "../../ui/primitives/Button"
import { AcceptanceRowBadge } from "./AcceptanceRowBadge"

export type AcceptanceCardProps = {
  intentId: string
  evidence: Evidence | undefined
  bundle: SpecBundle | undefined
  canAccept: boolean
  readOnly?: boolean
}

export const AcceptanceCard = ({
  intentId,
  evidence,
  bundle,
  canAccept,
  readOnly = false,
}: AcceptanceCardProps) => {
  const { t } = useTranslation()
  const accept = useAcceptIntent(intentId)
  const [accepted, setAccepted] = useState(false)
  const view = acceptanceView(evidence, bundle)

  return (
    <section className="p-acceptance" aria-labelledby="acceptance-title">
      <div className="p-acceptance__header">
        <h2 id="acceptance-title" className="p-intent-block__title">
          {t("intent.acceptance.title")}
        </h2>
        {view.source === "none" ? null : (
          <span className="p-acceptance__count">
            {t("intent.acceptance.metOfTotal", { met: view.met, total: view.total })}
          </span>
        )}
      </div>
      {view.source === "none" ? (
        <p className="muted">{t("intent.spec.notReady")}</p>
      ) : (
        <>
          {view.source === "spec" ? (
            <p className="p-acceptance__source">
              <span>{t("intent.acceptance.notVerifiedSource")}</span> ·{" "}
              <span>{t("intent.acceptance.specSource")}</span>
            </p>
          ) : null}
          <ul className="p-acceptance__rows">
            {view.rows.map((row) => (
              <li key={row.acId} className="p-acceptance__row">
                <code>{row.acId}</code>
                <span className="p-acceptance__text">{row.text}</span>
                <AcceptanceRowBadge status={row.status} />
              </li>
            ))}
          </ul>
          <p className="p-acceptance__consequence">{t("intent.acceptance.consequence")}</p>
        </>
      )}
      {readOnly ? null : canAccept && view.source !== "none" ? (
        accepted ? (
          <p className="p-acceptance__state">{t("intent.acceptance.accepted")}</p>
        ) : (
          <Button
            variant="primary"
            loading={accept.isPending}
            onClick={() => accept.mutate(undefined, { onSuccess: () => setAccepted(true) })}
          >
            {t("intent.actions.accept")}
          </Button>
        )
      ) : (
        <p className="hint">{t("intent.acceptance.acceptOnlyOwner")}</p>
      )}
    </section>
  )
}
