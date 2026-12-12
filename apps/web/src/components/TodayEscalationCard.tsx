import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useAnswerEscalation } from "../api/queries"
import type { TodayEscalation } from "../api/types"
import { Button, Card, RadioGroup, Sheet } from "../ui/primitives"

type TodayEscalationCardProps = {
  escalation: TodayEscalation
  canAnswer: boolean
  disabled: boolean
}

export const TodayEscalationCard = ({
  escalation,
  canAnswer,
  disabled,
}: TodayEscalationCardProps) => {
  const { t } = useTranslation()
  const answer = useAnswerEscalation(escalation.intentId)
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [answered, setAnswered] = useState(false)

  const handleSubmit = () => {
    if (selected === null) return
    answer.mutate(
      { batchId: escalation.batchId, escalationId: escalation.id, optionId: selected },
      {
        onSuccess: () => {
          setAnswered(true)
          setOpen(false)
        },
      },
    )
  }

  const showAction = canAnswer && !answered

  return (
    <>
      <Card
        title={escalation.intentTitle}
        tint="warning"
        footer={
          showAction ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => setOpen(true)}
            >
              {t("today.answer")}
            </Button>
          ) : undefined
        }
      >
        <p className="p-screen__meta">{escalation.question}</p>
        {escalation.context === "" ? null : (
          <p className="p-screen__meta">{escalation.context}</p>
        )}
        {answered ? <p className="p-screen__meta">{t("today.answered")}</p> : null}
      </Card>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={escalation.question}
        closeLabel={t("common.close")}
        footer={
          <Button
            variant="primary"
            disabled={selected === null || answer.isPending || disabled}
            loading={answer.isPending}
            onClick={handleSubmit}
          >
            {t("today.answer")}
          </Button>
        }
      >
        <RadioGroup
          label={t("intent.office.optionsLabel")}
          value={selected ?? ""}
          onChange={setSelected}
          options={escalation.options.map((option) => ({
            value: option.id,
            label: option.label,
          }))}
        />
      </Sheet>
    </>
  )
}
