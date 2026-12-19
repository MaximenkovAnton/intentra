import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useCreateRegistrationToken, useProject, useRevokeRunner, useRotateRunnerToken } from "../api/queries"
import { useMeContext, useQueue, useRenameRunner } from "../api/readModels"
import { manageRunner } from "../auth/permissions"
import { useHeartbeatClock, useOnline } from "../components/LiveStatusBanner"
import { RunnerCard } from "../components/RunnerCard"
import { RunnerDetailSheet } from "../components/RunnerDetailSheet"
import { RunnerProjectGroups } from "../components/RunnerOwnerGroups"
import { runnerSlotsOf } from "../components/runners/slots"
import { formatDateTime } from "../i18n/format"
import { useProjectRunnersQuery } from "./ProjectShellPage"
import { Banner, Button, ConfirmDialog, EmptyState, Skeleton } from "../ui/primitives"

const SKELETON_CARDS = 3

export const ProjectRunnersPage = ({ projectKey }: { projectKey: string }) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const runners = useProjectRunnersQuery()
  const projectQuery = useProject(projectKey)
  const queue = useQueue(projectQuery.data?.workspaceKey ?? null)
  const context = useMeContext()
  const createToken = useCreateRegistrationToken(projectKey)
  const renameRunner = useRenameRunner()
  const revokeRunner = useRevokeRunner()
  const rotateToken = useRotateRunnerToken()
  const apiErrorMessage = useApiErrorMessage()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [runnerToRevoke, setRunnerToRevoke] = useState<{ id: string; name: string } | null>(null)
  const now = useHeartbeatClock(useOnline())

  const user = context.data?.user
  const projectRole =
    context.data?.projects.find((project) => project.key === projectKey)?.role ?? null
  const canManageProject = projectRole === "owner"
  const items = runners.data?.items ?? []
  const groupProjects = [
    {
      key: projectKey,
      name: projectQuery.data?.name ?? projectKey,
      branch: projectQuery.data?.defaultBranch,
    },
  ]
  const queueRunners = new Map(
    (queue.data?.runners ?? []).map((queueRunner) => [queueRunner.runnerId, queueRunner]),
  )
  const slotsOf = (runnerId: string) => {
    const queueRunner = queueRunners.get(runnerId)
    return queueRunner === undefined ? null : runnerSlotsOf(queueRunner)
  }
  const refresh = () => {
    void runners.refetch()
  }

  const confirmRevokeRunner = () => {
    if (runnerToRevoke === null) return
    revokeRunner.mutate(runnerToRevoke.id, {
      onSuccess: () => {
        setRunnerToRevoke(null)
        refresh()
      },
    })
  }

  return (
    <section className="p-screen__section" aria-labelledby="project-runners-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h2 id="project-runners-title">{t("runners.projectTitle")}</h2>
          <p className="p-screen__meta">{t("runners.subtitle", { key: projectKey })}</p>
        </div>
        <div className="p-screen__toolbar">
          {canManageProject ? (
            <Button
              size="sm"
              loading={createToken.isPending}
              onClick={() => {
                createToken.mutate()
              }}
            >
              {t("runners.projectToken")}
            </Button>
          ) : (
            <span className="p-screen__meta">{t("runners.token.readOnly")}</span>
          )}
        </div>
      </header>

      {createToken.isError ? (
        <Banner severity="actionError">{apiErrorMessage(createToken.error)}</Banner>
      ) : null}
      {createToken.data === undefined ? null : (
        <div className="p-screen__rows">
          <p className="p-screen__meta">{t("runners.token.title")}</p>
          <code>{createToken.data.token}</code>
          <p className="p-screen__meta">
            {t("runners.token.expires", {
              date: formatDateTime(createToken.data.expiresAt, locale),
            })}
          </p>
          <p className="p-screen__meta">{t("runners.token.hint")}</p>
        </div>
      )}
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
      {revokeRunner.isError && runnerToRevoke === null ? (
        <Banner severity="actionError">{apiErrorMessage(revokeRunner.error)}</Banner>
      ) : null}

      <div className="p-screen__section">
        {runners.status === "pending" ? (
          <div className="p-screen__cards" aria-busy="true">
            {Array.from({ length: SKELETON_CARDS }, (_, index) => (
              <Skeleton key={index} lines={4} />
            ))}
          </div>
        ) : null}
        {runners.status === "error" ? (
          <Banner
            severity="actionError"
            action={
              <Button size="sm" variant="secondary" onClick={refresh}>
                {t("runners.retry")}
              </Button>
            }
          >
            {t("runners.loadError")}
          </Banner>
        ) : null}
        {runners.status === "success" ? (
          items.length === 0 ? (
            <EmptyState title={t("runners.emptyTitle")} description={t("runners.emptyText")} />
          ) : (
            <RunnerProjectGroups
              projects={groupProjects}
              items={items}
              renderRunner={(runner) => (
                <RunnerCard
                  key={runner.id}
                  runner={runner}
                  slots={slotsOf(runner.id)}
                  ownerName={runner.ownerName}
                  now={now}
                  locale={locale}
                  canManage={
                    manageRunner(runner.ownerUserId, user?.id) && runner.revokedAt === null
                  }
                  onDetails={() => {
                    setDetailId(runner.id)
                  }}
                  onRename={(name) => {
                    renameRunner.mutate({ runnerId: runner.id, input: { name } }, { onSuccess: refresh })
                  }}
                  onRotate={() => {
                    rotateToken.mutate(runner.id)
                  }}
                  onRevoke={() => {
                    revokeRunner.reset()
                    setRunnerToRevoke({ id: runner.id, name: runner.name })
                  }}
                />
              )}
            />
          )
        ) : null}
      </div>

      {detailId === null ? null : (
        <RunnerDetailSheet
          runnerId={detailId}
          onClose={() => {
            setDetailId(null)
          }}
        />
      )}
      {runnerToRevoke === null ? null : (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setRunnerToRevoke(null)
          }}
          title={t("runners.revokeConfirm.title")}
          closeLabel={t("common.close")}
          confirmLabel={t("runners.revokeConfirm.confirm")}
          cancelLabel={t("runners.revokeConfirm.cancel")}
          onConfirm={confirmRevokeRunner}
          confirmVariant="danger"
          pending={revokeRunner.isPending}
          error={revokeRunner.isError ? apiErrorMessage(revokeRunner.error) : undefined}
        >
          <p>{t("runners.revokeConfirm.consequence", { name: runnerToRevoke.name })}</p>
        </ConfirmDialog>
      )}
    </section>
  )
}
