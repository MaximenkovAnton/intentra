import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { IntentDetail } from "../../api/types"
import { Sheet } from "../../ui/primitives/Sheet"
import { FrontOfficePanel } from "./FrontOfficePanel"

export type FrontOfficeDrawerProps = {
  intentId: string
  detail: IntentDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  canWrite: boolean
}

export const FrontOfficeDrawer = ({
  intentId,
  detail,
  open,
  onOpenChange,
  canWrite,
}: FrontOfficeDrawerProps) => {
  const { t } = useTranslation()

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("intent.office.drawerTitle")}
      closeLabel={t("common.close")}
      side="right"
    >
      <section className="p-intent-office-card" aria-label={t("intent.office.cardTitle")}>
        <h3 className="p-intent-office-card__title">{detail.intent.title}</h3>
        {detail.card === null ? (
          <p className="hint">{t("intent.office.cardEmpty")}</p>
        ) : (
          <p className="p-intent-office-card__objective">{detail.card.objective}</p>
        )}
      </section>
      <section className="p-intent-office-escalations" aria-label={t("intent.office.escalationsTitle")}>
        <h3 className="p-intent-office-card__title">{t("intent.office.escalationsTitle")}</h3>
        {detail.openEscalations.length === 0 ? (
          <p className="hint">{t("intent.office.escalationsEmpty")}</p>
        ) : (
          <ul className="p-intent-office-rows">
            {detail.openEscalations.map((escalation) => (
              <li key={escalation.id}>
                <Link
                  className="p-intent-office-row"
                  to="/intents/$id"
                  params={{ id: intentId }}
                  search={{}}
                  onClick={() => onOpenChange(false)}
                >
                  {escalation.question}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <FrontOfficePanel intentId={intentId} variant="full" canWrite={canWrite} />
    </Sheet>
  )
}
