import { Link, Outlet } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import {
  useAcceptSpec,
  useCancelIntent,
  useEvidence,
  useIntent,
  usePauseIntent,
  usePlan,
  useResumeIntent,
  useResumeStage,
  useRetryIntent,
  useReworkIntent,
  useUpdateIntentPriority,
} from "../api/queries"
import { useIntentOverview, useMeContext, useWorkflows } from "../api/readModels"
import type { ReworkIntentInput } from "../api/types"
import { canEdit, canManage } from "../auth/permissions"
import { IntentTabs } from "../components/intent/IntentTabs"
import { StatusBadge } from "../components/StatusBadge"
import { useUnsavedWork } from "../pwa/unsavedWork"
import { taskWorkflowOf } from "./intentWorkflow"
import { intentDots, intentTimeInState, projectRole } from "./intentWorkspace"
import { Breadcrumbs } from "../ui/primitives/Breadcrumbs"
import { Button } from "../ui/primitives/Button"
import { Dialog } from "../ui/primitives/Dialog"
import { Textarea } from "../ui/primitives/Field"
import { Listbox } from "../ui/primitives/Listbox"
import { ProgressDots } from "../ui/primitives/ProgressDots"
import { intentTone, pausedTone, PRIORITY_LEVELS, priorityTone } from "../ui/status"

const TERMINAL = new Set(["accepted", "rejected", "cancelled", "dropped"])

type ReworkTarget = ReworkIntentInput["target"]

const ReworkForm = ({ intentId, onClose }: { intentId: string; onClose: () => void }) => {
  const { t } = useTranslation()
  const rework = useReworkIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [reason, setReason] = useState("")
  const [target, setTarget] = useState<ReworkTarget>("build")
  const [error, setError] = useState<string | null>(null)
  useUnsavedWork(reason.trim() !== "" || target !== "build")

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = reason.trim()
    if (trimmed === "") {
      setError(t("intent.actions.reworkReasonRequired"))
      return
    }
    setError(null)
    rework.mutate({ reason: trimmed, target }, { onSuccess: () => onClose() })
  }

  return (
    <form className="p-intent-rework" onSubmit={handleSubmit} noValidate>
      <Textarea
        label={t("intent.actions.reworkReason")}
        value={reason}
        error={error ?? undefined}
        onChange={(event) => setReason(event.target.value)}
      />
      <Listbox
        label={t("intent.actions.reworkTarget")}
        value={target}
        onValueChange={(next) => {
          if (next === "build" || next === "plan") setTarget(next)
        }}
        options={[
          { value: "build", label: t("intent.actions.targets.build") },
          { value: "plan", label: t("intent.actions.targets.plan") },
        ]}
      />
      {rework.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(rework.error)}
        </p>
      ) : null}
      <div className="p-screen__actions">
        <Button type="submit" variant="primary" loading={rework.isPending}>
          {t("intent.actions.reworkSubmit")}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  )
}

const CancelConfirm = ({ intentId, onClose }: { intentId: string; onClose: () => void }) => {
  const { t } = useTranslation()
  const cancel = useCancelIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t("intent.actions.cancelConfirm")}
      closeLabel={t("common.close")}
      footer={
        <Button
          variant="danger"
          loading={cancel.isPending}
          onClick={() => cancel.mutate(undefined, { onSuccess: onClose })}
        >
          {t("intent.actions.cancelConfirmSubmit")}
        </Button>
      }
    >
      {cancel.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(cancel.error)}
        </p>
      ) : null}
    </Dialog>
  )
}

export const IntentShellPage = ({ intentId }: { intentId: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const intent = useIntent(intentId)
  const overview = useIntentOverview(intentId)
  const plan = usePlan(intentId)
  const workflows = useWorkflows()
  const context = useMeContext()
  const evidence = useEvidence(intentId)
  const retry = useRetryIntent(intentId)
  const pause = usePauseIntent(intentId)
  const resume = useResumeIntent(intentId)
  const resumeStage = useResumeStage(intentId)
  const acceptSpec = useAcceptSpec(intentId)
  const updatePriority = useUpdateIntentPriority(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [isReworking, setIsReworking] = useState(false)
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const projectId = intent.data?.intent.projectId
  const project = context.data?.projects.find((entry) => entry.id === projectId)
  const role = projectRole(context.data, projectId, intent.data?.intent.workspaceKey)
  const activeStartedAt = overview.data?.activeJob?.startedAt ?? null

  useEffect(() => {
    if (activeStartedAt === null) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [activeStartedAt])

  const closeCancelConfirm = () => {
    setIsConfirmingCancel(false)
  }

  if (intent.isPending) {
    return (
      <div className="p-intent-loading" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }

  if (intent.isError) {
    return (
      <section className="p-screen">
        <p className="field__error" role="alert">
          {t("intent.loadError")}
        </p>
        <Link className="p-button p-button--secondary p-button--md" to="/projects">
          {t("notFound.back")}
        </Link>
      </section>
    )
  }

  const data = intent.data
  const terminal = TERMINAL.has(data.intent.status)
  const manage = canManage(role)
  const edit = canEdit(role)
  const stages = evidence.data?.stages ?? []
  const latestStage = stages.at(-1)
  const hasActiveStage = stages.some(
    (stage) => stage.status === "pending" || stage.status === "running",
  )
  const failureReason =
    !terminal &&
    !hasActiveStage &&
    latestStage !== undefined &&
    (latestStage.status === "failed" || latestStage.status === "blocked")
      ? latestStage.error
      : null
  const blockedStage =
    !terminal && latestStage !== undefined && latestStage.status === "blocked"
      ? latestStage
      : null
  const dots = intentDots({
    status: data.intent.status,
    stages,
    gates: evidence.data?.gates ?? [],
    plan: plan.data,
    jobs: evidence.data?.jobs ?? [],
    verdicts: evidence.data?.verdicts ?? [],
    taskWorkflow: (task) => taskWorkflowOf(task, workflows.data),
  })
  const doneDots = dots.filter((state) => state === "done").length
  const dotsLabel =
    t("intent.dots.label", { done: doneDots }) +
    (dots.includes("live") ? t("intent.dots.liveSuffix") : "")
  const timeInState = intentTimeInState(
    {
      status: data.intent.status,
      createdAt: data.intent.createdAt,
      acceptedAt: data.intent.acceptedAt,
      activeJob: overview.data?.activeJob ?? null,
      stages,
    },
    now,
    locale,
  )

  return (
    <section className="p-intent-shell">
      <header className="p-intent-header">
        <div className="p-intent-header__title">
          <Breadcrumbs
            label={t("intent.breadcrumbs.label")}
            items={[
              { label: t("intent.breadcrumbs.root"), href: "/intents" },
              { label: data.intent.title },
            ]}
          />
          <h1 id="intent-title" tabIndex={-1}>
            {data.intent.title}
          </h1>
          <p className="p-intent-header__meta">
            <StatusBadge
              label={t(`intents.statuses.${data.intent.status}`)}
              tone={intentTone(data.intent.status)}
            />
            <StatusBadge
              label={t(`intents.priority.${data.intent.priority}`)}
              tone={priorityTone(data.intent.priority)}
            />
            {data.intent.pausedAt === null ? null : (
              <StatusBadge label={t("intent.actions.paused")} tone={pausedTone(data.intent.pausedAt)} />
            )}
            <time title={t(timeInState.titleKey)}>{timeInState.text}</time>
            <ProgressDots
              states={dots}
              label={dotsLabel}
              legend={t("intent.dots.legend")}
              legendRegress={t("intent.dots.legendRegress")}
              legendTrigger={t("intent.dots.legendTrigger")}
              closeLabel={t("common.close")}
            />
            {project === undefined ? null : (
              <Link to="/intents" search={{ project: project.key }}>
                {project.name}
              </Link>
            )}
          </p>
          <p className="p-intent-header__description">{data.intent.statement}</p>
        </div>
        <div className="p-screen__actions">
          <Link
            id="front-office-trigger"
            className="p-button p-button--secondary p-button--md"
            to="/intents/$id/office"
            params={{ id: intentId }}
          >
            {t("intent.office.title")}
          </Link>
          {edit ? (
            <Listbox
              label={t("intents.priority.label")}
              value={data.intent.priority}
              disabled={updatePriority.isPending}
              onValueChange={(next) => {
                const level = PRIORITY_LEVELS.find((value) => value === next)
                if (level !== undefined) updatePriority.mutate(level)
              }}
              options={PRIORITY_LEVELS.map((value) => ({
                value,
                label: t(`intents.priority.${value}`),
              }))}
            />
          ) : null}
          {updatePriority.isError ? (
            <p className="field__error" role="alert">
              {apiErrorMessage(updatePriority.error)}
            </p>
          ) : null}
          {manage && data.intent.status === "awaiting_acceptance" && !isReworking ? (
            <Button variant="secondary" onClick={() => setIsReworking(true)}>
              {t("intent.actions.rework")}
            </Button>
          ) : null}
          {edit && !terminal && latestStage?.status === "failed" ? (
            <Button
              variant="primary"
              loading={retry.isPending}
              onClick={() => retry.mutate()}
            >
              {t("intent.actions.retry")}
            </Button>
          ) : null}
          {edit && !terminal && data.intent.pausedAt === null ? (
            <Button variant="secondary" loading={pause.isPending} onClick={() => pause.mutate()}>
              {t("intent.actions.pause")}
            </Button>
          ) : null}
          {edit && !terminal && data.intent.pausedAt !== null ? (
            <Button variant="secondary" loading={resume.isPending} onClick={() => resume.mutate()}>
              {t("intent.actions.resume")}
            </Button>
          ) : null}
          {edit && !terminal ? (
            <Button variant="danger" onClick={() => setIsConfirmingCancel(true)}>
              {t("intent.actions.cancel")}
            </Button>
          ) : null}
        </div>
      </header>
      {failureReason === null ? null : (
        <div className="p-intent-failure" role="alert">
          <h2>{t("intent.failure.title")}</h2>
          <p className="field__error">{failureReason}</p>
          {blockedStage !== null && edit ? (
            <>
              <p className="p-intent-failure__hint">{t("intent.actions.resumeHint")}</p>
              <div className="p-screen__actions">
                <Button
                  variant="primary"
                  loading={resumeStage.isPending}
                  onClick={() => resumeStage.mutate()}
                >
                  {t("intent.actions.resumeStage")}
                </Button>
                {blockedStage.kind === "spec_critic" ? (
                  <Button
                    variant="secondary"
                    loading={acceptSpec.isPending}
                    onClick={() => acceptSpec.mutate()}
                  >
                    {t("intent.actions.acceptSpec")}
                  </Button>
                ) : null}
              </div>
              {resumeStage.isError ? (
                <p className="field__error" role="alert">
                  {apiErrorMessage(resumeStage.error)}
                </p>
              ) : null}
              {acceptSpec.isError ? (
                <p className="field__error" role="alert">
                  {apiErrorMessage(acceptSpec.error)}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      )}
      {retry.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(retry.error)}
        </p>
      ) : null}
      {pause.isError || resume.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(pause.isError ? pause.error : resume.error)}
        </p>
      ) : null}
      {isReworking ? (
        <ReworkForm intentId={intentId} onClose={() => setIsReworking(false)} />
      ) : null}
      {isConfirmingCancel ? (
        <CancelConfirm intentId={intentId} onClose={closeCancelConfirm} />
      ) : null}
      <IntentTabs intentId={intentId}>
        <Outlet />
      </IntentTabs>
    </section>
  )
}
