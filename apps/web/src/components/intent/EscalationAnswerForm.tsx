import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useAnswerEscalation } from "../../api/queries"
import type { Escalation } from "../../api/types"
import { Button } from "../../ui/primitives/Button"
import { Textarea } from "../../ui/primitives/Field"
import { RadioGroup } from "../../ui/primitives/Radio"

const CUSTOM_OPTION = "custom"

export type EscalationAnswerFormProps = {
  intentId: string
  escalation: Escalation
  onAnswered: (escalationId: string) => void
}

export const EscalationAnswerForm = ({
  intentId,
  escalation,
  onAnswered,
}: EscalationAnswerFormProps) => {
  const { t } = useTranslation()
  const answer = useAnswerEscalation(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [option, setOption] = useState(escalation.recommendation ?? escalation.defaultOption)
  const [custom, setCustom] = useState("")
  const [note, setNote] = useState("")
  const [validation, setValidation] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedNote = note.trim()
    const withNote = trimmedNote === "" ? {} : { note: trimmedNote }
    const onSuccess = () => {
      setSent(true)
      onAnswered(escalation.id)
    }
    if (option === CUSTOM_OPTION) {
      const customAnswer = custom.trim()
      if (customAnswer === "") {
        setValidation(t("intent.office.customRequired"))
        return
      }
      setValidation(null)
      answer.mutate(
        { batchId: escalation.batchId, escalationId: escalation.id, customAnswer, ...withNote },
        { onSuccess },
      )
      return
    }
    setValidation(null)
    answer.mutate(
      {
        batchId: escalation.batchId,
        escalationId: escalation.id,
        optionId: option,
        ...withNote,
      },
      { onSuccess },
    )
  }

  if (sent) {
    return (
      <p className="p-escalation__state" role="status">
        {t("intent.office.answerSent")}
      </p>
    )
  }

  return (
    <form className="p-intent-answer-form" onSubmit={submit} noValidate>
      <RadioGroup
        label={t("intent.office.optionsLabel")}
        value={option}
        onChange={setOption}
        options={[
          ...escalation.options.map((item) => ({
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
          })),
          { value: CUSTOM_OPTION, label: t("intent.office.customOption") },
        ]}
      />
      {option === CUSTOM_OPTION ? (
        <Textarea
          label={t("intent.office.customOption")}
          value={custom}
          placeholder={t("intent.office.customPlaceholder")}
          error={validation ?? undefined}
          onChange={(event) => setCustom(event.target.value)}
        />
      ) : null}
      <Textarea
        label={t("intent.office.note")}
        value={note}
        placeholder={t("intent.office.notePlaceholder")}
        onChange={(event) => setNote(event.target.value)}
      />
      {answer.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(answer.error)}
        </p>
      ) : null}
      <div className="p-screen__actions">
        <Button type="submit" variant="primary" size="sm" loading={answer.isPending}>
          {t("intent.office.answer")}
        </Button>
      </div>
    </form>
  )
}
