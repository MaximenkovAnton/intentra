import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "@tanstack/react-router"
import type { IntentPriority, IntentSummary } from "../../api/types"
import {
  usePauseIntent,
  useResumeIntent,
  useRetryIntent,
  useUpdateIntentPriority,
} from "../../api/queries"
import { formatElapsedClock, formatRelativeTime } from "../../i18n/time"
import { intentBodyOf } from "../../pages/workHome"
import { dotsFor } from "../../pages/intentList"
import { PauseIcon, PlayIcon } from "../../ui/icons"
import { PriorityIcon } from "../../ui/primitives/PriorityIcon"
import { PriorityMenu } from "../../ui/primitives/PriorityMenu"
import type { PriorityOption } from "../../ui/primitives/PriorityMenu"
import { ProgressDots } from "../../ui/primitives/ProgressDots"
import { StatusDot } from "../../ui/primitives/StatusDot"
import { intentTone, PRIORITY_LEVELS } from "../../ui/status"

const priorityOptions = (t: (key: string) => string): PriorityOption[] =>
  PRIORITY_LEVELS.map((level) => ({
    level,
    label: t(`priority.levels.${level}`),
    consequence: t(`priority.consequences.${level}`),
  }))

type IntentRowProps = {
  intent: IntentSummary
  editable: boolean
}

export const IntentRow = ({ intent, editable }: IntentRowProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const updatePriority = useUpdateIntentPriority(intent.id)
  const pause = usePauseIntent(intent.id)
  const resume = useResumeIntent(intent.id)
  const retry = useRetryIntent(intent.id)
  const [priorityOpen, setPriorityOpen] = useState(false)
  const body = intentBodyOf(intent)
  const states = dotsFor(intent)
  const doneDots = states.filter((state) => state === "done").length
  const priorityLabel = t(`priority.levels.${intent.priority}`)
  const priorityAria = t("priority.chipLabel", { label: priorityLabel })
  const changePriorityAria = t("work.rows.changePriority", { label: priorityLabel })
  const time =
    body.group === "active"
      ? formatElapsedClock(intent.elapsedMs)
      : formatRelativeTime(body.timeIso, new Date(), locale)
  const timeTitle =
    body.group === "active"
      ? t("work.rows.timeActive")
      : body.group === "queued"
        ? t("work.rows.timeQueued")
        : t("work.rows.timeDone")
  const visibleProjects = body.projectKeys.slice(0, 3)

  return (
    <article className="p-work-row">
      <div className="p-work-row__main">
        <Link className="p-work-row__title" to="/intents/$id" params={{ id: intent.id }}>
          {intent.title}
        </Link>
        <span className="p-work-row__state">
          <StatusDot tone={intentTone(intent.status)} label={t(`intents.statuses.${intent.status}`)} />
          <span>{t(`intents.statuses.${intent.status}`)}</span>
        </span>
      </div>
      <div className="p-work-row__meta">
        <span className="p-work-row__projects" aria-label={t("work.rows.projects")}>
          {visibleProjects.map((key) => (
            <span key={key} className="p-project-chip">
              {key}
            </span>
          ))}
          {body.extraProjects > 0 ? (
            <span className="p-project-chip">{t("work.rows.moreProjects", { count: body.extraProjects })}</span>
          ) : null}
        </span>
        <ProgressDots states={states} label={t("work.rows.dots", { done: doneDots })} />
        <time className="p-work-row__time" dateTime={body.timeIso} title={timeTitle}>
          {time}
        </time>
        <span className="p-work-row__author">{t("work.rows.author", { name: intent.author.name })}</span>
        {intent.pausedAt === null ? null : (
          <span className="p-work-row__paused">{t("work.rows.paused")}</span>
        )}
        <span className="p-work-row__actions">
          {editable ? (
            <PriorityMenu
              value={intent.priority}
              options={priorityOptions(t)}
              onChange={(level: IntentPriority) => {
                updatePriority.mutate(level)
              }}
              open={priorityOpen}
              onOpenChange={setPriorityOpen}
              trigger={
                <button
                  type="button"
                  className="p-work-row__priority"
                  aria-haspopup="menu"
                  aria-expanded={priorityOpen}
                  aria-label={changePriorityAria}
                  title={changePriorityAria}
                >
                  <PriorityIcon level={intent.priority} />
                </button>
              }
            />
          ) : (
            <span className="p-work-row__priority" role="img" aria-label={priorityAria}>
              <PriorityIcon level={intent.priority} />
            </span>
          )}
          {editable && body.group !== "done" && intent.pausedAt === null ? (
            <button
              type="button"
              className="p-work-row__action"
              aria-label={t("work.rows.pause")}
              title={t("work.rows.pause")}
              onClick={() => {
                pause.mutate()
              }}
            >
              <PauseIcon />
            </button>
          ) : null}
          {editable && intent.pausedAt !== null ? (
            <button
              type="button"
              className="p-work-row__action"
              aria-label={t("work.rows.resume")}
              title={t("work.rows.resume")}
              onClick={() => {
                resume.mutate()
              }}
            >
              <PlayIcon />
            </button>
          ) : null}
          {editable && intent.status === "rejected" ? (
            <button
              type="button"
              className="p-work-row__action"
              aria-label={t("work.rows.retry")}
              title={t("work.rows.retry")}
              onClick={() => {
                retry.mutate()
              }}
            >
              <PlayIcon />
            </button>
          ) : null}
        </span>
      </div>
    </article>
  )
}
