import { Link, useParams } from "@tanstack/react-router"
import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { ApiRequestError, isNotFoundError } from "../api/errors"
import { useDropIntent, useIntent, useStartIntent } from "../api/queries"
import { useIntentOverview, useMeContext, useWorkflows } from "../api/readModels"
import type { Escalation, IntentStatus } from "../api/types"
import { canEdit } from "../auth/permissions"
import { EscalationAnswerForm } from "../components/intent/EscalationAnswerForm"
import { FrontOfficePanel } from "../components/intent/FrontOfficePanel"
import { IntentParticipants } from "../components/intent/IntentParticipants"
import { StatusBadge } from "../components/StatusBadge"
import { useUnsavedWork } from "../pwa/unsavedWork"
import { Breadcrumbs } from "../ui/primitives/Breadcrumbs"
import { Button } from "../ui/primitives/Button"
import { Dialog } from "../ui/primitives/Dialog"
import { Textarea } from "../ui/primitives/Field"
import { intentTone } from "../ui/status"
import { intentWorkflowOf, workflowTitleKey } from "./intentWorkflow"
import { projectRole } from "./intentWorkspace"

const TERMINAL_STATUSES = new Set<IntentStatus>(["accepted", "rejected", "cancelled", "dropped"])

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiRequestError ? error.message : fallback

const DropForm = ({ intentId, onClose }: { intentId: string; onClose: () => void }) => {
  const { t } = useTranslation()
  const drop = useDropIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  useUnsavedWork(reason.trim() !== "")

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = reason.trim()
    if (trimmed === "") {
      setError(t("intent.office.dropReasonRequired"))
      return
    }
    setError(null)
    drop.mutate(trimmed, { onSuccess: () => onClose() })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t("intent.office.dropTitle")}
      closeLabel={t("common.close")}
    >
      <form className="p-intent-rework" onSubmit={handleSubmit} noValidate>
        <Textarea
          label={t("intent.office.dropReason")}
          value={reason}
          maxLength={2000}
          error={error ?? undefined}
          onChange={(event) => setReason(event.target.value)}
        />
        {drop.isError ? (
          <p className="field__error" role="alert">
            {apiErrorMessage(drop.error)}
          </p>
        ) : null}
        <div className="p-screen__actions">
          <Button type="submit" variant="danger" loading={drop.isPending}>
            {t("intent.office.dropSubmit")}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export const IntentOfficeRoute = () => {
  const intentId = (useParams({ strict: false }) as { id?: string }).id
  return intentId === undefined ? null : <IntentOfficePage intentId={intentId} />
}

export const IntentOfficePage = ({ intentId }: { intentId: string }) => {
  const { t } = useTranslation()
  const detail = useIntent(intentId)
  const overview = useIntentOverview(intentId)
  const workflows = useWorkflows()
  const start = useStartIntent(intentId)
  const context = useMeContext()
  const apiErrorMessage = useApiErrorMessage()
  const [answered, setAnswered] = useState<readonly Escalation[]>([])
  const [isDropping, setIsDropping] = useState(false)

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
  const canWrite = canEdit(projectRole(context.data, data.intent.projectId, data.intent.workspaceKey))
  const answeredIds = new Set(answered.map((escalation) => escalation.id))
  const open = data.openEscalations.filter((escalation) => !answeredIds.has(escalation.id))
  const status = data.intent.status
  const workflow = intentWorkflowOf(data, workflows.data)
  const workflowName =
    workflow === null
      ? data.intent.workflowId
      : t(workflowTitleKey(workflow.id), { defaultValue: workflow.title })
  const canStart =
    canWrite &&
    !start.isSuccess &&
    (status === "draft" || status === "clarifying") &&
    overview.data !== undefined &&
    overview.data.stages.length === 0 &&
    overview.data.activeJob === null
  const canDrop = canWrite && !TERMINAL_STATUSES.has(status)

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
          <p className="p-intent-header__meta">
            <StatusBadge
              label={t(`intents.statuses.${status}`)}
              tone={intentTone(status)}
            />
            {workflowName === null ? (
              <span className="muted">{t("intent.office.workflowPending")}</span>
            ) : (
              <span className="badge">
                {t("intent.execution.workflowBadge", { workflow: workflowName })}
              </span>
            )}
          </p>
        </div>
        <div className="p-screen__actions">
          {canStart ? (
            <Button
              variant="primary"
              loading={start.isPending}
              onClick={() => start.mutate()}
            >
              {t("intent.office.start")}
            </Button>
          ) : null}
          {canDrop ? (
            <Button variant="danger" onClick={() => setIsDropping(true)}>
              {t("intent.office.drop")}
            </Button>
          ) : null}
          <Link
            className="p-button p-button--ghost p-button--sm"
            to="/intents/$id"
            params={{ id: intentId }}
          >
            {t("intent.office.backToOverview")}
          </Link>
        </div>
      </header>
      {start.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(start.error)}
        </p>
      ) : null}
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
      {isDropping ? (
        <DropForm intentId={intentId} onClose={() => setIsDropping(false)} />
      ) : null}
    </section>
  )
}
