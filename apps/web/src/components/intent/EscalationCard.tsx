import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useAnswerEscalation } from "../../api/queries"
import type { Escalation } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Badge } from "../../ui/primitives/Badge"
import { Button } from "../../ui/primitives/Button"
import { Textarea } from "../../ui/primitives/Field"
import { RadioGroup } from "../../ui/primitives/Radio"
import { Sheet } from "../../ui/primitives/Sheet"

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

export type EscalationAnswerSheetProps = {
  intentId: string
  escalation: Escalation
  open: boolean
  onOpenChange: (open: boolean) => void
  onAnswered: (escalationId: string) => void
}

export const EscalationAnswerSheet = ({
  intentId,
  escalation,
  open,
  onOpenChange,
  onAnswered,
}: EscalationAnswerSheetProps) => {
  const { t } = useTranslation()
  const answer = useAnswerEscalation(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [option, setOption] = useState(escalation.recommendation ?? escalation.defaultOption)
  const [note, setNote] = useState("")
  const [validation, setValidation] = useState<string | null>(null)

  const submit = () => {
    if (option === "") {
      setValidation(t("intent.office.optionRequired"))
      return
    }
    setValidation(null)
    const trimmed = note.trim()
    answer.mutate(
      {
        escalationId: escalation.id,
        optionId: option,
        ...(trimmed === "" ? {} : { note: trimmed }),
      },
      {
        onSuccess: () => {
          onAnswered(escalation.id)
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={escalation.question}
      closeLabel={t("common.close")}
    >
      <div className="p-intent-answer-sheet">
        <p className="muted">{escalation.context}</p>
        <RadioGroup
          label={t("intent.office.optionsLabel")}
          value={option}
          onChange={setOption}
          options={escalation.options.map((item) => ({
            value: item.id,
            label: item.label,
            detail: (
              <>
                {item.id === escalation.recommendation ? (
                  <span>{t("intent.office.recommendationText")}</span>
                ) : null}
                <span>
                  {item.reversible === false
                    ? t("intent.office.irreversible")
                    : t("intent.office.reversible")}
                </span>
              </>
            ),
          }))}
        />
        <Textarea
          label={t("intent.office.note")}
          value={note}
          placeholder={t("intent.office.notePlaceholder")}
          onChange={(event) => setNote(event.target.value)}
        />
        {validation === null ? null : (
          <p className="field__error" role="alert">
            {validation}
          </p>
        )}
        {answer.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(answer.error)}
          </p>
        ) : null}
        <div className="p-intent-answer-sheet__actions">
          <Button variant="primary" loading={answer.isPending} onClick={submit}>
            {t("intent.office.answer")}
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("intent.office.later")}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
