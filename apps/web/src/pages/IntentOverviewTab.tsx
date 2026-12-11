import { Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useEvidence, useIntent, usePlan } from "../api/queries"
import { useIntentOverview, useMeContext, useWorkflows } from "../api/readModels"
import type { Escalation } from "../api/types"
import { canEdit } from "../auth/permissions"
import { EscalationAnswerForm } from "../components/intent/EscalationAnswerForm"
import { EscalationCard } from "../components/intent/EscalationCard"
import { Button } from "../ui/primitives/Button"
import { Sheet } from "../ui/primitives/Sheet"
import { Skeleton } from "../ui/primitives/Skeleton"
import { StageRail } from "../ui/primitives/StageRail"
import {
  intentWorkflowOf,
  stageLabelKey,
  taskWorkflowOf,
  workflowRail,
} from "./intentWorkflow"
import { intentTimeInState, nextRailKind, projectRole, taskState } from "./intentWorkspace"

export { stageLabelKey }

export const IntentOverviewTab = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const detail = useIntent(intentId)
  const overview = useIntentOverview(intentId)
  const evidence = useEvidence(intentId)
  const plan = usePlan(intentId)
  const workflows = useWorkflows()
  const context = useMeContext()
  const [answeredIds, setAnsweredIds] = useState<readonly string[]>([])
  const [answerTarget, setAnswerTarget] = useState<Escalation | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const activeStartedAt = overview.data?.activeJob?.startedAt ?? null

  useEffect(() => {
    if (activeStartedAt === null) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [activeStartedAt])

  const data = detail.data
  const role = projectRole(context.data, data?.intent.projectId, data?.intent.workspaceKey)
  const canAnswer = canEdit(role)
  const escalations = data?.openEscalations ?? []
  const pendingEscalations = escalations.filter(
    (escalation) => !answeredIds.includes(escalation.id),
  )
  const awaitingAcceptance = data?.intent.status === "awaiting_acceptance"

  const stages = overview.data?.stages ?? []
  const workflow = intentWorkflowOf(detail.data, workflows.data)
  const rail = workflow === null ? null : workflowRail(workflow, stages)
  const railItems =
    rail === null
      ? []
      : rail.steps.map((step) => ({
          kind: step.kind,
          label: t(stageLabelKey(step.kind), { defaultValue: step.title }),
          state: step.state,
        }))
  const railLabel = rail === null ? "" : (railItems[rail.position - 1]?.label ?? "")

  const tasks = plan.data?.tasks ?? []
  const taskJobs = evidence.data?.jobs ?? []
  const verdicts = evidence.data?.verdicts ?? []
  const doneTasks = tasks.filter(
    (task) => taskState(task, taskJobs, verdicts, taskWorkflowOf(task, workflows.data)) === "done",
  ).length

  const activeJob = overview.data?.activeJob ?? null
  const nextKind = overview.data === undefined ? null : nextRailKind(overview.data)
  const timeInState =
    data === undefined
      ? null
      : intentTimeInState(
          {
            status: data.intent.status,
            createdAt: data.intent.createdAt,
            acceptedAt: data.intent.acceptedAt,
            activeJob,
            stages,
          },
          now,
          locale,
        )
  const nowLabel =
    activeJob === null
      ? null
      : activeJob.stage === null
        ? t("intent.overview.nowTitle")
        : t(stageLabelKey(activeJob.stage))
  const nextLabel = awaitingAcceptance
    ? t("intent.overview.nextAccept")
    : nextKind === null
      ? null
      : t(stageLabelKey(nextKind))

  return (
    <div className="p-intent-tab-surface">
      {overview.isPending ? (
        <section className="p-intent-block" aria-busy="true">
          <h2 className="p-intent-block__title">{t("intent.overview.positionEstablished")}</h2>
          <Skeleton lines={3} />
        </section>
      ) : overview.isError ? (
        <section className="p-intent-block">
          <h2 className="p-intent-block__title">{t("intent.overview.positionEstablished")}</h2>
          <p className="field__error" role="alert">
            {t("intent.overview.blockError")}
          </p>
          <Button variant="ghost" size="sm" onClick={() => void overview.refetch()}>
            {t("intent.overview.retry")}
          </Button>
        </section>
      ) : (
        <>
          <section className="p-intent-block" aria-labelledby="intent-established-title">
            <h2 id="intent-established-title" className="p-intent-block__title">
              {t("intent.overview.positionEstablished")}
            </h2>
            {workflows.isPending ? (
              <Skeleton lines={2} />
            ) : workflows.isError ? (
              <>
                <p className="field__error" role="alert">
                  {t("intent.overview.blockError")}
                </p>
                <Button variant="ghost" size="sm" onClick={() => void workflows.refetch()}>
                  {t("intent.overview.retry")}
                </Button>
              </>
            ) : rail === null ? (
              <p className="muted">{t("intent.overview.workflowPending")}</p>
            ) : (
              <>
                <StageRail
                  items={railItems}
                  valueText={t("intent.rail.valueText", {
                    position: rail.position,
                    total: rail.total,
                    label: railLabel,
                  })}
                  progressLabel={t("intent.stageProgress")}
                  variant="compact"
                />
                {doneTasks === 0 ? null : (
                  <p className="muted">
                    {t("intent.overview.tasksDone", { done: doneTasks, total: tasks.length })}
                  </p>
                )}
              </>
            )}
          </section>
          <section className="p-intent-block" aria-labelledby="intent-now-title">
            <h2 id="intent-now-title" className="p-intent-block__title">
              {t("intent.overview.positionNow")}
            </h2>
            {activeJob === null ? (
              <p className="muted">{t("intent.overview.nowIdle")}</p>
            ) : (
              <p className="p-intent-now">
                <span className="p-intent-now__stage">{nowLabel}</span>
                {timeInState === null ? null : (
                  <time className="p-intent-now__clock" title={t(timeInState.titleKey)}>
                    {timeInState.text}
                  </time>
                )}
              </p>
            )}
          </section>
          <section className="p-intent-block" aria-labelledby="intent-next-title">
            <h2 id="intent-next-title" className="p-intent-block__title">
              {t("intent.overview.positionNext")}
            </h2>
            {nextLabel === null ? (
              <p className="muted">{t("intent.overview.nextEmpty")}</p>
            ) : (
              <p>{nextLabel}</p>
            )}
          </section>
        </>
      )}
      {detail.isPending ? (
        <section className="p-intent-block" aria-busy="true">
          <h2 className="p-intent-block__title">{t("intent.overview.attentionAcceptTitle")}</h2>
          <Skeleton lines={2} />
        </section>
      ) : null}
      {detail.isError ? (
        <section className="p-intent-block">
          <h2 className="p-intent-block__title">{t("intent.overview.attentionAcceptTitle")}</h2>
          <p className="field__error" role="alert">
            {t("intent.overview.blockError")}
          </p>
          <Button variant="ghost" size="sm" onClick={() => void detail.refetch()}>
            {t("intent.overview.retry")}
          </Button>
        </section>
      ) : null}
      {!detail.isPending && !detail.isError && (pendingEscalations.length > 0 || awaitingAcceptance) ? (
        <section className="p-intent-block" aria-labelledby="intent-attention-title">
          <h2 id="intent-attention-title" className="p-intent-block__title">
            {t("intent.overview.attentionAcceptTitle")}
          </h2>
          {awaitingAcceptance ? (
            <>
              <p>{t("intent.overview.attentionAcceptText")}</p>
              <Link
                className="p-intent-block__link"
                to="/intents/$id/acceptance"
                params={{ id: intentId }}
              >
                {t("intent.overview.attentionAcceptLink")}
              </Link>
            </>
          ) : null}
          {pendingEscalations.map((escalation) => (
            <EscalationCard
              key={escalation.id}
              escalation={escalation}
              answered={false}
              canAnswer={canAnswer}
              onAnswer={setAnswerTarget}
            />
          ))}
        </section>
      ) : null}
      <section className="p-intent-block" aria-labelledby="intent-details-title">
        <h2 id="intent-details-title" className="p-intent-block__title">
          {t("intent.overview.detailLinksTitle")}
        </h2>
        <p className="muted">{t("intent.overview.detailLinksText")}</p>
        <div className="p-screen__actions">
          <Link
            className="p-button p-button--secondary p-button--md"
            to="/intents/$id/execution"
            params={{ id: intentId }}
          >
            {t("intent.execution.title")}
          </Link>
          <Link
            className="p-button p-button--secondary p-button--md"
            to="/intents/$id/acceptance"
            params={{ id: intentId }}
          >
            {t("intent.acceptance.title")}
          </Link>
          <Link
            className="p-button p-button--secondary p-button--md"
            to="/intents/$id/office"
            params={{ id: intentId }}
          >
            {t("intent.office.title")}
          </Link>
        </div>
      </section>
      {answerTarget === null ? null : (
        <Sheet
          open
          onOpenChange={(open) => {
            if (!open) setAnswerTarget(null)
          }}
          title={answerTarget.question}
          closeLabel={t("common.close")}
        >
          <EscalationAnswerForm
            intentId={intentId}
            escalation={answerTarget}
            onAnswered={(escalationId) => {
              setAnsweredIds((current) => [...current, escalationId])
              setAnswerTarget(null)
            }}
          />
        </Sheet>
      )}
    </div>
  )
}
