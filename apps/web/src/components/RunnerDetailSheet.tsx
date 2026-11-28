import { useTranslation } from "react-i18next"
import { useMeContext, useRunnerDetail } from "../api/readModels"
import { manageRunner } from "../auth/permissions"
import { formatDuration } from "../i18n/format"
import { Badge, Banner, Button, Sheet, Skeleton } from "../ui/primitives"
import { runnerTone } from "../ui/status"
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
  const title =
    detail.data === undefined
      ? t("runners.detail")
      : t("runners.detailTitle", { name: detail.data.runner.name })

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
      {detail.status === "success" ? (
        <div className="p-screen__rows">
          <p className="p-screen__inline">
            <Badge tone={runnerTone(detail.data.runner.status)}>
              {t(`runners.statuses.${detail.data.runner.status}`)}
            </Badge>
            <span>
              {detail.data.runner.os} / {detail.data.runner.arch}
            </span>
            <span>{detail.data.runner.version}</span>
          </p>
          <RunnerUpdateCell
            runner={detail.data.runner}
            canManage={manageRunner(
              context.data?.user.isAdmin === true ? "admin" : null,
              detail.data.runner.ownerUserId,
              context.data?.user.id,
            )}
          />
          <p className="p-screen__meta">
            {detail.data.heartbeat.ageMs === null
              ? t("runners.never")
              : t("runners.activity", {
                  time: formatDuration(detail.data.heartbeat.ageMs, locale),
                })}
          </p>
          {detail.data.projectKeys.length === 0 ? null : (
            <p className="p-screen__inline">
              <span className="p-screen__meta">{t("runners.project")}</span>
              <span>{detail.data.projectKeys.join(", ")}</span>
            </p>
          )}
          {detail.data.activeJob === null ? (
            <p className="p-screen__meta">{t("runners.noActiveJob")}</p>
          ) : (
            <p className="p-screen__inline">
              <span className="p-screen__meta">{t("runners.activeJob")}</span>
              <span>{detail.data.activeJob.intentTitle}</span>
            </p>
          )}
          {detail.data.branch === null ? null : (
            <p className="p-screen__meta">{detail.data.branch}</p>
          )}
          {detail.data.commit === null ? null : (
            <p className="p-screen__meta">{detail.data.commit}</p>
          )}
          {detail.data.prUrl === null ? null : <p className="p-screen__meta">{detail.data.prUrl}</p>}
        </div>
      ) : null}
    </Sheet>
  )
}
