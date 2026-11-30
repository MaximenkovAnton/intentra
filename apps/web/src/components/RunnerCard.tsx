import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ActiveJobRef, Runner } from "../api/types"
import { formatDuration } from "../i18n/format"
import { useUnsavedWork } from "../pwa/unsavedWork"
import { Badge, Button, Card, Input } from "../ui/primitives"
import { runnerDisplayStatus, runnerTone } from "../ui/status"
import { RunnerTelemetry } from "./RunnerTelemetry"
import { RunnerUpdateCell } from "./RunnerUpdateCell"

export type RunnerCardProps = {
  runner: Runner
  activeJob?: ActiveJobRef | null
  canManage: boolean
  now: number
  locale: string
  onDetails: () => void
  onRename: (name: string) => void
  onRotate: () => void
  onRevoke: () => void
}

export const RunnerCard = ({
  runner,
  activeJob = null,
  canManage,
  now,
  locale,
  onDetails,
  onRename,
  onRotate,
  onRevoke,
}: RunnerCardProps) => {
  const { t } = useTranslation()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(runner.name)
  useUnsavedWork(renaming && name !== runner.name)
  const displayStatus = runnerDisplayStatus(runner)
  const activity =
    runner.lastSeenAt === null
      ? t("runners.never")
      : t("runners.activity", { time: formatDuration(now - Date.parse(runner.lastSeenAt), locale) })

  const startRename = () => {
    setName(runner.name)
    setRenaming(true)
  }

  const submitRename = () => {
    const trimmed = name.trim()
    if (trimmed.length === 0) return
    onRename(trimmed)
    setRenaming(false)
  }

  return (
    <Card
      title={runner.name}
      footer={
        <div className="p-screen__actions">
          <Button size="sm" variant="secondary" onClick={onDetails}>
            {t("runners.detail")}
          </Button>
          {canManage ? (
            <>
              <Button size="sm" variant="secondary" onClick={startRename}>
                {t("runners.rename")}
              </Button>
              <Button size="sm" variant="ghost" onClick={onRotate}>
                {t("runners.rotate")}
              </Button>
              <Button size="sm" variant="danger" onClick={onRevoke}>
                {t("runners.revoke")}
              </Button>
            </>
          ) : (
            <span className="p-screen__meta">{t("runners.viewOnly")}</span>
          )}
        </div>
      }
    >
      <div className="p-screen__rows">
        <p className="p-screen__meta">
          {runner.os} / {runner.arch}
        </p>
        <p className="p-screen__inline">
          <span className="p-screen__meta">{t("runners.version")}</span>
          <span>{runner.version}</span>
        </p>
        <p className="p-screen__inline">
          <Badge tone={runnerTone(displayStatus)}>
            {t(`runners.statuses.${displayStatus}`)}
          </Badge>
          <span className="p-screen__meta">{activity}</span>
        </p>
        {activeJob === null ? null : (
          <p className="p-screen__inline">
            <span className="p-screen__meta">{t("runners.activeJob")}</span>
            <span>{activeJob.intentTitle}</span>
          </p>
        )}
        <RunnerTelemetry runner={runner} />
        {canManage ? (
          <details className="runner-update-card">
            <summary>{t("runners.updates.title")}</summary>
            <RunnerUpdateCell runner={runner} canManage />
          </details>
        ) : null}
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
      </div>
    </Card>
  )
}
