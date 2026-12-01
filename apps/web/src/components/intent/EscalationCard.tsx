import { useTranslation } from "react-i18next"
import type { Escalation } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Badge } from "../../ui/primitives/Badge"
import { Button } from "../../ui/primitives/Button"

export type EscalationCardProps = {
  escalation: Escalation
  answered: boolean
  canAnswer: boolean
  onAnswer: (escalation: Escalation) => void
}

export const EscalationCard = ({
  escalation,
  answered,
  canAnswer,
  onAnswer,
}: EscalationCardProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"

  if (answered) {
    return (
      <article className="p-escalation" aria-label={escalation.question}>
        <p className="p-escalation__state">{t("intent.office.answerSent")}</p>
      </article>
    )
  }

  return (
    <article className="p-escalation" aria-label={escalation.question}>
      <div className="p-escalation__header">
        <h3 className="p-escalation__question">{escalation.question}</h3>
        <Badge tone="warning">{t("intent.office.escalationsTitle")}</Badge>
      </div>
      <p className="p-escalation__context">{escalation.context}</p>
      <ul className="p-escalation__options">
        {escalation.options.map((option) => (
          <li key={option.id} className="p-escalation__option">
            <span className="p-escalation__option-label">{option.label}</span>
            {option.id === escalation.recommendation ? (
              <Badge tone="info">{t("intent.office.recommendationText")}</Badge>
            ) : null}
            {option.meaning === undefined ? null : (
              <span className="p-escalation__option-meaning">{option.meaning}</span>
            )}
            <span className="p-escalation__option-flag">
              {option.reversible === false
                ? t("intent.office.irreversible")
                : t("intent.office.reversible")}
            </span>
          </li>
        ))}
      </ul>
      {escalation.expiresAt === null ? null : (
        <p className="hint">
          {t("intent.office.expires", { date: formatDateTime(escalation.expiresAt, locale) })}
        </p>
      )}
      {canAnswer ? (
        <Button variant="primary" size="sm" onClick={() => onAnswer(escalation)}>
          {t("intent.office.answer")}
        </Button>
      ) : (
        <p className="p-escalation__state">{t("intent.office.viewerCannotAnswer")}</p>
      )}
    </article>
  )
}
