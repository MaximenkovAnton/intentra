import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useRevokeRunner, useRotateRunnerToken } from "../api/queries"
import { useMeContext, useRenameRunner, useRunnerDetail } from "../api/readModels"
import { manageRunner } from "../auth/permissions"
import { formatDuration } from "../i18n/format"
import { stageLabelKey } from "../pages/intentWorkflow"
import { Badge, Banner, Button, ConfirmDialog, Input, Sheet, Skeleton } from "../ui/primitives"
import { runnerDisplayStatus, runnerTone } from "../ui/status"
import { RunnerProjectBindings } from "./RunnerCard"
import { RunnerTelemetry } from "./RunnerTelemetry"
import { RunnerUpdateCell } from "./RunnerUpdateCell"

export type RunnerDetailSheetProps = {
  runnerId: string
  onClose: () => void
}

export const RunnerDetailSheet = ({ runnerId, onClose }: RunnerDetailSheetProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const detail = useRunnerDetail(runnerId)
  const context = useMeContext()
  const renameRunner = useRenameRunner()
  const rotateToken = useRotateRunnerToken()
  const revokeRunner = useRevokeRunner()
  const apiErrorMessage = useApiErrorMessage()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState("")
  const [confirmingRevoke, setConfirmingRevoke] = useState(false)
  const title =
    detail.data === undefined
      ? t("runners.detail")
      : t("runners.detailTitle", { name: detail.data.runner.name })
  const runner = detail.data?.runner
  const displayStatus = runner === undefined ? undefined : runnerDisplayStatus(runner)
  const canManage =
    runner !== undefined &&
    manageRunner(runner.ownerUserId, context.data?.user.id) &&
    runner.revokedAt === null
  const environments =
    runner === undefined || runner.adapters.length === 0
      ? t("runners.telemetry.unavailable")
      : runner.adapters.map((adapter) => adapter.label).join(", ")
  const projectNames = Object.fromEntries(
    (context.data?.projects ?? []).map((project) => [project.key, project.name]),
  )

  const submitRename = () => {
    const trimmed = name.trim()
    if (trimmed.length === 0) return
    renameRunner.mutate({ runnerId, input: { name: trimmed } })
    setRenaming(false)
  }

  const confirmRevoke = () => {
    revokeRunner.mutate(runnerId, {
      onSuccess: () => {
        setConfirmingRevoke(false)
        onClose()
      },
    })
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={title}
      closeLabel={t("common.close")}
    >
      {detail.status === "pending" ? <Skeleton lines={4} /> : null}
      {detail.status === "error" ? (
        <Banner
          severity="actionError"
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void detail.refetch()
              }}
            >
              {t("runners.retry")}
            </Button>
          }
        >
          {t("runners.loadError")}
        </Banner>
      ) : null}
      {detail.status === "success" && runner !== undefined && displayStatus !== undefined ? (
        <div className="p-screen__rows">
          <p className="p-screen__inline">
            <Badge tone={runnerTone(displayStatus)}>
              {t(`runners.statuses.${displayStatus}`)}
            </Badge>
            <span>
              {runner.os} / {runner.arch}
            </span>
            <span>{runner.version}</span>
          </p>
          <p className="p-screen__inline">
            <span className="p-screen__meta">{t("runners.owner")}</span>
            <span>{detail.data.ownerName}</span>
          </p>
          <RunnerTelemetry runner={runner} />
          <p className="p-screen__inline">
            <span className="p-screen__meta">{t("runners.environments")}</span>
            <span>{environments}</span>
          </p>
          <div className="p-screen__rows">
            <p className="p-screen__meta">{t("runners.agents.title")}</p>
            <ul className="p-screen__rows">
              <li>{t("runners.agents.codex")}</li>
              <li>{t("runners.agents.claude")}</li>
              <li>{t("runners.agents.deepseek")}</li>
            </ul>
          </div>
          <p className="p-screen__meta">
            {detail.data.heartbeat.ageMs === null
              ? t("runners.never")
              : t("runners.activity", {
                  time: formatDuration(detail.data.heartbeat.ageMs, locale),
                })}
          </p>
          {detail.data.projectKeys.length === 0 && detail.data.staleProjectKeys.length === 0 ? null : (
            <RunnerProjectBindings
              projectKeys={detail.data.projectKeys}
              staleProjectKeys={detail.data.staleProjectKeys}
              projectNames={projectNames}
            />
          )}
          {detail.data.activeJobs.length === 0 ? (
            <p className="p-screen__meta">{t("runners.noActiveJobs")}</p>
          ) : (
            <div className="p-screen__rows">
              <p className="p-screen__meta">{t("runners.activeJobs")}</p>
              <ul className="p-screen__rows p-runner-active-jobs">
                {detail.data.activeJobs.map((job) => (
                  <li className="p-screen__inline" key={job.id}>
                    <Link to="/intents/$id" params={{ id: job.intentId }}>
                      {job.intentTitle}
                    </Link>
                    {job.stage === null ? null : (
                      <span className="p-screen__meta">{t(stageLabelKey(job.stage))}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {detail.data.branch === null ? null : (
            <p className="p-screen__meta">{detail.data.branch}</p>
          )}
          {detail.data.commit === null ? null : (
            <p className="p-screen__meta">{detail.data.commit}</p>
          )}
          {detail.data.prUrl === null ? null : <p className="p-screen__meta">{detail.data.prUrl}</p>}
          {canManage ? (
            <>
              <div className="p-screen__actions">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setName(runner.name)
                    setRenaming(true)
                  }}
                >
                  {t("runners.rename")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    rotateToken.mutate(runnerId)
                  }}
                >
                  {t("runners.rotate")}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    revokeRunner.reset()
                    setConfirmingRevoke(true)
                  }}
                >
                  {t("runners.revoke")}
                </Button>
              </div>
              {renaming ? (
                <form
                  className="p-screen__rows"
                  onSubmit={(event) => {
                    event.preventDefault()
                    submitRename()
                  }}
                >
                  <Input
                    label={t("runners.name")}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <div className="p-screen__actions">
                    <Button type="submit" size="sm" disabled={name.trim().length === 0}>
                      {t("common.save")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setRenaming(false)
                      }}
                    >
                      {t("common.cancel")}
                    </Button>
                  </div>
                </form>
              ) : null}
              <details className="runner-update-detail">
                <summary>{t("runners.updates.title")}</summary>
                <RunnerUpdateCell runner={runner} canManage />
              </details>
            </>
          ) : (
            <p className="p-screen__meta">{t("runners.viewOnly")}</p>
          )}
        </div>
      ) : null}
      {rotateToken.data === undefined ? null : (
        <Banner severity="info">
          <span className="p-screen__inline">
            <span>{t("runners.rotateHint")}</span>
            <code>{rotateToken.data.token}</code>
          </span>
        </Banner>
      )}
      {rotateToken.isError ? (
        <Banner severity="actionError">{apiErrorMessage(rotateToken.error)}</Banner>
      ) : null}
      {renameRunner.isError ? (
        <Banner severity="actionError">{apiErrorMessage(renameRunner.error)}</Banner>
      ) : null}
      {revokeRunner.isError && !confirmingRevoke ? (
        <Banner severity="actionError">{apiErrorMessage(revokeRunner.error)}</Banner>
      ) : null}
      {confirmingRevoke && runner !== undefined ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setConfirmingRevoke(false)
          }}
          title={t("runners.revokeConfirm.title")}
          closeLabel={t("common.close")}
          confirmLabel={t("runners.revokeConfirm.confirm")}
          cancelLabel={t("runners.revokeConfirm.cancel")}
          onConfirm={confirmRevoke}
          confirmVariant="danger"
          pending={revokeRunner.isPending}
          error={revokeRunner.isError ? apiErrorMessage(revokeRunner.error) : undefined}
        >
          <p>{t("runners.revokeConfirm.consequence", { name: runner.name })}</p>
        </ConfirmDialog>
      ) : null}
    </Sheet>
  )
}
