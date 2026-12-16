import { useSearch } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useProjects, useRevokeRunner, useRotateRunnerToken } from "../api/queries"
import {
  useBatchPause,
  useMeContext,
  useQueue,
  useRenameRunner,
  useRunnerList,
} from "../api/readModels"
import { manageRunner } from "../auth/permissions"
import { ConnectRunnerDialog } from "../components/ConnectRunnerDialog"
import { LiveStatusBanner, useHeartbeatClock, useOnline } from "../components/LiveStatusBanner"
import { RunnerCard } from "../components/RunnerCard"
import { RunnerDetailSheet } from "../components/RunnerDetailSheet"
import { RunnerProjectGroups } from "../components/RunnerOwnerGroups"
import type { RunnerProjectGroup } from "../components/RunnerOwnerGroups"
import { CapacityHero } from "../components/runners/CapacityHero"
import { QueueTable } from "../components/runners/QueueTable"
import { runnerSlotsOf } from "../components/runners/slots"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { Banner, Button, ConfirmDialog, EmptyState, Skeleton } from "../ui/primitives"

const SKELETON_CARDS = 3

export const RunnersPage = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const search = useSearch({ strict: false }) as {
    runner?: string
    workspace?: string
    project?: string
  }
  const runners = useRunnerList()
  const context = useMeContext()
  const projectsQuery = useProjects()
  const workspaceKey = search.workspace ?? context.data?.activeWorkspace?.key ?? null
  const queue = useQueue(workspaceKey)
  const batchPause = useBatchPause()
  const stream = useShellStream()
  const online = useOnline()
  const renameRunner = useRenameRunner()
  const revokeRunner = useRevokeRunner()
  const rotateToken = useRotateRunnerToken()
  const apiErrorMessage = useApiErrorMessage()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [connectOpen, setConnectOpen] = useState(false)
  const [connectProjectKey, setConnectProjectKey] = useState<string | undefined>(undefined)
  const [runnerToRevoke, setRunnerToRevoke] = useState<{ id: string; name: string } | null>(null)
  const now = useHeartbeatClock(online)

  const user = context.data?.user
  const projects = context.data?.projects ?? []
  const projectNames = Object.fromEntries(projects.map((project) => [project.key, project.name]))
  const connectProjects = projects.filter((project) => project.role === "owner")
  const workspaceRole =
    context.data?.workspaces.find((workspace) => workspace.key === workspaceKey)?.role ??
    context.data?.activeWorkspace?.role
  const canConnect = workspaceRole === "owner"
  const items = runners.data?.items ?? []
  const groupProjects = (() => {
    const byKey = new Map<string, RunnerProjectGroup>()
    const workspaceProjects = (projectsQuery.data?.items ?? []).filter(
      (project) => workspaceKey === null || project.workspaceKey === workspaceKey,
    )
    for (const project of workspaceProjects) {
      byKey.set(project.key, {
        key: project.key,
        name: project.name,
        branch: project.defaultBranch,
      })
    }
    for (const runner of items) {
      for (const key of runner.projectKeys ?? []) {
        if (!byKey.has(key)) {
          byKey.set(key, { key, name: projectNames[key] ?? key })
        }
      }
    }
    return [...byKey.values()]
  })()
  const queueRunners = new Map(
    (queue.data?.runners ?? []).map((queueRunner) => [queueRunner.runnerId, queueRunner]),
  )
  const slotsOf = (runnerId: string) => {
    const queueRunner = queueRunners.get(runnerId)
    return queueRunner === undefined ? null : runnerSlotsOf(queueRunner)
  }
  const highlightId =
    search.runner !== undefined && items.some((item) => item.id === search.runner)
      ? search.runner
      : null

  useEffect(() => {
    if (highlightId === null) return
    document.getElementById(`runner-${highlightId}`)?.scrollIntoView({ block: "center" })
  }, [highlightId])

  const closeDetail = () => {
    setDetailId(null)
  }

  const openConnect = (projectKey?: string) => {
    setConnectProjectKey(projectKey)
    setConnectOpen(true)
  }

  const confirmRevokeRunner = () => {
    if (runnerToRevoke === null) return
    revokeRunner.mutate(runnerToRevoke.id, {
      onSuccess: () => {
        setRunnerToRevoke(null)
      },
    })
  }

  return (
    <section className="p-screen" aria-labelledby="runners-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1 id="runners-title">{t("runners.title")}</h1>
          <p className="p-screen__meta">{t("runners.globalSubtitle")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void runners.refetch()
              void context.refetch()
              void projectsQuery.refetch()
            }}
          >
            {t("runners.refresh")}
          </Button>
          {connectProjects.length > 0 && items.length > 0 ? (
            <Button
              size="sm"
              onClick={() => {
                openConnect()
              }}
            >
              {t("runners.connect")}
            </Button>
          ) : null}
        </div>
      </header>

      <LiveStatusBanner stream={stream} online={online} />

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
      {batchPause.isError ? (
        <Banner severity="actionError">{apiErrorMessage(batchPause.error)}</Banner>
      ) : null}

      {queue.status === "error" ? (
        <p className="p-screen__meta">{t("runners.queue.loadError")}</p>
      ) : null}
      {queue.data === undefined ? null : (
        <>
          <CapacityHero view={queue.data} />
          <QueueTable
            view={queue.data}
            project={search.project}
            canConnect={canConnect}
            onConnectProject={() => {
              openConnect(search.project)
            }}
          />
        </>
      )}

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
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void runners.refetch()
                }}
              >
                {t("runners.retry")}
              </Button>
            }
          >
            {t("runners.loadError")}
          </Banner>
        ) : null}
        {runners.status === "success" ? (
          items.length === 0 ? (
            <EmptyState
              title={t("runners.emptyTitle")}
              description={t("runners.emptyText")}
              action={
                connectProjects.length === 0 ? undefined : (
                  <Button
                    onClick={() => {
                      openConnect()
                    }}
                  >
                    {t("runners.connect")}
                  </Button>
                )
              }
            />
          ) : (
            <>
              <div className="p-screen__heading">
                <h2 className="p-screen__section-title">{t("runners.byProject")}</h2>
                <p className="p-screen__meta">{t("runners.byProjectHint")}</p>
              </div>
              <RunnerProjectGroups
                projects={groupProjects}
                items={items}
                canConnectProject={(projectKey) =>
                  connectProjects.some((project) => project.key === projectKey)
                }
                onConnectProject={openConnect}
                renderRunner={(runner) => (
                  <div
                    id={`runner-${runner.id}`}
                    key={runner.id}
                    className={
                      runner.id === highlightId
                        ? "p-runner-row p-runner-row--highlight"
                        : "p-runner-row"
                    }
                  >
                    <RunnerCard
                      runner={runner}
                      slots={slotsOf(runner.id)}
                      projectKeys={runner.projectKeys}
                      staleProjectKeys={runner.staleProjectKeys}
                      projectNames={projectNames}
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
                        renameRunner.mutate({ runnerId: runner.id, input: { name } })
                      }}
                      onPause={() => {
                        batchPause.mutate({
                          runnerId: runner.id,
                          input: { paused: runner.batchPausedAt === null },
                        })
                      }}
                      onRotate={() => {
                        rotateToken.mutate(runner.id)
                      }}
                      onRevoke={() => {
                        revokeRunner.reset()
                        setRunnerToRevoke({ id: runner.id, name: runner.name })
                      }}
                    />
                  </div>
                )}
              />
              {runners.data?.nextCursor === null || runners.data?.nextCursor === undefined ? null : (
                <p className="p-screen__meta">{t("runners.pagination.firstPage")}</p>
              )}
            </>
          )
        ) : null}
      </div>

      {detailId === null ? null : (
        <RunnerDetailSheet runnerId={detailId} onClose={closeDetail} />
      )}
      {connectOpen ? (
        <ConnectRunnerDialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setConnectOpen(false)
              setConnectProjectKey(undefined)
            }
          }}
          projects={connectProjects}
          initialProjectKey={connectProjectKey}
        />
      ) : null}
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
