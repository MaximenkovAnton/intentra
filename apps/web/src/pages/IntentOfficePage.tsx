import { Link, useParams } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError, isNotFoundError } from "../api/errors"
import { useIntent } from "../api/queries"
import { useMeContext } from "../api/readModels"
import type { Escalation } from "../api/types"
import { canEdit } from "../auth/permissions"
import { EscalationAnswerForm } from "../components/intent/EscalationAnswerForm"
import { FrontOfficePanel } from "../components/intent/FrontOfficePanel"
import { IntentParticipants } from "../components/intent/IntentParticipants"
import { Breadcrumbs } from "../ui/primitives/Breadcrumbs"
import { Button } from "../ui/primitives/Button"
import { projectRole } from "./intentWorkspace"

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiRequestError ? error.message : fallback

export const IntentOfficeRoute = () => {
  const intentId = (useParams({ strict: false }) as { id?: string }).id
  return intentId === undefined ? null : <IntentOfficePage intentId={intentId} />
}

export const IntentOfficePage = ({ intentId }: { intentId: string }) => {
  const { t } = useTranslation()
  const detail = useIntent(intentId)
  const context = useMeContext()
  const [answered, setAnswered] = useState<readonly Escalation[]>([])

  if (detail.isError) {
    if (isNotFoundError(detail.error)) {
      return (
        <section className="p-screen">
          <p className="field__error" role="alert">
            {t("intent.office.notFound")}
          </p>
          <Link className="p-button p-button--secondary p-button--md" to="/intents">
            {t("intent.breadcrumbs.root")}
          </Link>
        </section>
      )
    }
    return (
      <section className="p-screen">
        <p className="field__error" role="alert">
          {messageOf(detail.error, t("errors.UNKNOWN"))}
        </p>
        <Button variant="secondary" onClick={() => void detail.refetch()}>
          {t("intent.overview.retry")}
        </Button>
      </section>
    )
  }

  if (detail.isPending) {
    return (
      <section className="p-screen" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </section>
    )
  }

  const data = detail.data
  const me = context.data?.user
  const canWrite = canEdit(projectRole(context.data, data.intent.projectId))
  const answeredIds = new Set(answered.map((escalation) => escalation.id))
  const open = data.openEscalations.filter((escalation) => !answeredIds.has(escalation.id))

  return (
    <section className="p-screen">
      <Breadcrumbs
        label={t("intent.breadcrumbs.label")}
        items={[
          { label: t("intent.breadcrumbs.root"), href: "/intents" },
          { label: data.intent.title, href: `/intents/${intentId}` },
          { label: t("intent.office.title") },
        ]}
      />
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1 id="intent-office-title" tabIndex={-1}>
            {t("intent.office.title")}
          </h1>
        </div>
        <Link
          className="p-button p-button--ghost p-button--sm"
          to="/intents/$id"
          params={{ id: intentId }}
        >
          {t("intent.office.backToOverview")}
        </Link>
      </header>
      <div className="p-intent-tab-surface">
        <IntentParticipants participants={data.participants ?? []} meId={me?.id} />
        <section className="p-intent-block" aria-labelledby="intent-office-escalations-title">
          <h2 id="intent-office-escalations-title" className="p-intent-block__title">
            {t("intent.office.escalationsTitle")}
          </h2>
          {open.length === 0 && answered.length === 0 ? (
            <p className="muted">{t("intent.office.escalationsEmpty")}</p>
          ) : null}
          {open.map((escalation) => (
            <article className="p-escalation" aria-label={escalation.question} key={escalation.id}>
              <h3 className="p-escalation__question">{escalation.question}</h3>
              <p className="p-escalation__context">{escalation.context}</p>
              {canWrite ? (
                <EscalationAnswerForm
                  intentId={intentId}
                  escalation={escalation}
                  onAnswered={() =>
                    setAnswered((current) => [...current, escalation])
                  }
                />
              ) : (
                <ul className="p-escalation__options">
                  {escalation.options.map((option) => (
                    <li key={option.id} className="p-escalation__option">
                      <span className="p-escalation__option-label">{option.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
          {answered.map((escalation) => (
            <article className="p-escalation" aria-label={escalation.question} key={escalation.id}>
              <p className="p-escalation__state" role="status">
                {t("intent.office.answerSent")}
              </p>
            </article>
          ))}
        </section>
        <section className="p-intent-block" aria-labelledby="intent-office-history-title">
          <h2 id="intent-office-history-title" className="p-intent-block__title">
            {t("intent.office.historyTitle")}
          </h2>
          <FrontOfficePanel intentId={intentId} canWrite={canWrite} />
        </section>
      </div>
    </section>
  )
}
