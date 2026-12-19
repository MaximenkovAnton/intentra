import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "@tanstack/react-router"
import { queuePosition } from "../../pages/intentScreen"
import type { IntentPanel, QueuePosition } from "../../pages/intentScreen"
import type { QueueView } from "@intentra/contracts"

export type NowPanelLink = {
  panel: IntentPanel
  label: string
  enabled: boolean
}

export type NowAsideProps = {
  stageLabel: string | null
  projectName: string | null
  taskTitle: string | null
  what: string
  nextLabel: string | null
  time: { text: string; titleKey: string } | null
  queue: QueueView | undefined
  intentId: string
  links: readonly NowPanelLink[]
  primary: ReactNode
}

const queueReasonKey = (reason: string): string => `intentScreen.queue.reasons.${reason}`

export const NowAside = ({
  stageLabel,
  projectName,
  taskTitle,
  what,
  nextLabel,
  time,
  queue,
  intentId,
  links,
  primary,
}: NowAsideProps) => {
  const { t } = useTranslation()
  const position: QueuePosition | null = queuePosition(queue, intentId)

  return (
    <aside className="p-intent-now" aria-labelledby="intent-now-title">
      <h2 id="intent-now-title" className="p-intent-now__title">
        {t("intentScreen.now.title")}
      </h2>
      <p className="p-intent-now__what">{what}</p>
      {nextLabel === null ? null : (
        <p className="p-intent-now__next">
          {t("intent.overview.nextLabel", { label: nextLabel })}
        </p>
      )}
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
      <p className="p-intent-now__promise">{t("intentScreen.now.promise")}</p>
      {primary}
      <nav className="p-intent-now__links" aria-label={t("intentScreen.now.panels")}>
        {links.map((link) =>
          link.enabled ? (
            <Link
              key={link.panel}
              className="p-intent-now__link"
              to="/intents/$id"
              params={{ id: intentId }}
              search={{ panel: link.panel }}
            >
              {link.label}
            </Link>
          ) : (
            <span
              key={link.panel}
              className="p-intent-now__link p-intent-now__link--disabled"
              aria-disabled="true"
            >
              <span>{link.label}</span>
              <span className="muted">{t("intentScreen.now.notYet")}</span>
            </span>
          ),
        )}
      </nav>
    </aside>
  )
}
