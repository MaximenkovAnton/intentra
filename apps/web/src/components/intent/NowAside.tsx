import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { queuePosition } from "../../pages/intentScreen"
import type { QueuePosition } from "../../pages/intentScreen"
import type { QueueView } from "@intentra/contracts"

export type NowAsideProps = {
  stageLabel: string | null
  projectName: string | null
  taskTitle: string | null
  nextLabel: string | null
  time: { text: string; titleKey: string } | null
  queue: QueueView | undefined
  intentId: string
  primary: ReactNode
}

const queueReasonKey = (reason: string): string => `intentScreen.queue.reasons.${reason}`

export const NowAside = ({
  stageLabel,
  projectName,
  taskTitle,
  nextLabel,
  time,
  queue,
  intentId,
  primary,
}: NowAsideProps) => {
  const { t } = useTranslation()
  const position: QueuePosition | null = queuePosition(queue, intentId)

  return (
    <aside className="p-intent-now" aria-labelledby="intent-now-title">
      <h2 id="intent-now-title" className="p-intent-now__title">
        {t("intentScreen.now.title")}
      </h2>
      <dl className="p-intent-now__facts">
        <dt>{t("intentScreen.now.stage")}</dt>
        <dd>{stageLabel ?? t("intentScreen.now.idle")}</dd>
        <dt>{t("intentScreen.now.project")}</dt>
        <dd>{projectName ?? t("intentScreen.now.empty")}</dd>
        <dt>{t("intentScreen.now.task")}</dt>
        <dd>{taskTitle ?? t("intentScreen.now.empty")}</dd>
        <dt>{t("intentScreen.now.time")}</dt>
        <dd>
          {time === null ? (
            t("intentScreen.now.empty")
          ) : (
            <time title={t(time.titleKey)}>{time.text}</time>
          )}
        </dd>
        <dt>{t("intentScreen.now.next")}</dt>
        <dd>{nextLabel ?? t("intentScreen.now.empty")}</dd>
        <dt>{t("intentScreen.now.queue")}</dt>
        <dd>
          {position === null
            ? t("intentScreen.now.queueEmpty")
            : t("intentScreen.now.queueLine", {
                position: position.position,
                reason: t(queueReasonKey(position.reason)),
              })}
        </dd>
      </dl>
      {primary}
    </aside>
  )
}
