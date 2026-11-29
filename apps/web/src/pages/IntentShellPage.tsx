import { Link, Outlet, useNavigate, useSearch } from "@tanstack/react-router"
import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import {
  useAcceptSpec,
  useCancelIntent,
  useEvidence,
  useIntent,
  useResumeStage,
  useRetryIntent,
  useReworkIntent,
} from "../api/queries"
import { useMeContext } from "../api/readModels"
import type { ReworkIntentInput } from "../api/types"
import { canEdit, canManage } from "../auth/permissions"
import { FrontOfficeDrawer } from "../components/intent/FrontOfficeDrawer"
import { IntentTabs } from "../components/intent/IntentTabs"
import { StatusBadge } from "../components/StatusBadge"
import { useUnsavedWork } from "../pwa/unsavedWork"
import { projectRole } from "./intentWorkspace"
import { Button } from "../ui/primitives/Button"
import { Dialog } from "../ui/primitives/Dialog"
import { Select, Textarea } from "../ui/primitives/Field"
import { intentTone } from "../ui/status"

const TERMINAL = new Set(["accepted", "rejected", "cancelled"])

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
      <Select
        label={t("intent.actions.reworkTarget")}
        value={target}
        onChange={(event) => {
          if (event.target.value === "build" || event.target.value === "plan") {
            setTarget(event.target.value)
          }
        }}
      >
        <option value="build">{t("intent.actions.targets.build")}</option>
        <option value="plan">{t("intent.actions.targets.plan")}</option>
      </Select>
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
  const { t } = useTranslation()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { office?: string }
  const intent = useIntent(intentId)
  const context = useMeContext()
  const evidence = useEvidence(intentId)
  const retry = useRetryIntent(intentId)
  const resumeStage = useResumeStage(intentId)
  const acceptSpec = useAcceptSpec(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [isReworking, setIsReworking] = useState(false)
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false)
  const projectId = intent.data?.intent.projectId
  const project = context.data?.projects.find((entry) => entry.id === projectId)
  const role = projectRole(context.data, projectId)

  const closeCancelConfirm = () => {
    setIsConfirmingCancel(false)
  }

  const closeOffice = () => {
    void navigate({ to: "/intents/$id", params: { id: intentId }, search: {} })
    window.setTimeout(() => document.getElementById("front-office-trigger")?.focus(), 0)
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

  return (
    <section className="p-intent-shell">
      <header className="p-intent-header">
        <div className="p-intent-header__title">
          <h1 id="intent-title" tabIndex={-1}>
            {data.intent.title}
          </h1>
          <p className="p-intent-header__meta">
            <StatusBadge
              label={t(`intents.statuses.${data.intent.status}`)}
              tone={intentTone(data.intent.status)}
            />
            {project === undefined ? null : (
              <>
                {" · "}
                <Link to="/intents" search={{ project: project.key }}>
                  {project.name}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="p-screen__actions">
          {manage && data.intent.status === "awaiting_acceptance" && !isReworking ? (
            <Button variant="secondary" onClick={() => setIsReworking(true)}>
              {t("intent.actions.rework")}
            </Button>
          ) : null}
          {edit && data.intent.status === "draft" ? (
            <Button
              variant="primary"
              loading={retry.isPending}
              onClick={() => retry.mutate()}
            >
              {t("intent.actions.retry")}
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
      {isReworking ? (
        <ReworkForm intentId={intentId} onClose={() => setIsReworking(false)} />
      ) : null}
      {isConfirmingCancel ? (
        <CancelConfirm intentId={intentId} onClose={closeCancelConfirm} />
      ) : null}
      <IntentTabs intentId={intentId}>
        <Outlet />
      </IntentTabs>
      <FrontOfficeDrawer
        intentId={intentId}
        detail={data}
        open={search.office === "1"}
        onOpenChange={(open) => {
          if (!open) closeOffice()
        }}
        canWrite={edit}
      />
    </section>
  )
}
