import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type {
  ProjectRef,
  ReplaceRunnerGroupsInput,
  RunnerGroup,
  RunnerGroupReason,
  RunnerGroupState,
} from "@intentra/contracts"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useContinueOnAuto, useReplaceRunnerGroups } from "../../api/queries"
import { useRunnerGroups, useRunnerList } from "../../api/readModels"
import { runnerGroupReasonKey } from "../../pages/intentScreen"
import { Button } from "../../ui/primitives/Button"
import { Checkbox } from "../../ui/primitives/Checkbox"
import { Combobox } from "../../ui/primitives/Combobox"
import { Dialog } from "../../ui/primitives/Dialog"
import { Menu } from "../../ui/primitives/Menu"

type DraftGroup = {
  key: string
  id?: string
  runnerId: string | null
  projectIds: string[]
  eligibleRunnerIds: string[]
  state: RunnerGroupState
  reason: RunnerGroupReason | null
  projectKeys: Record<string, string>
}

const draftOf = (groups: readonly RunnerGroup[]): DraftGroup[] =>
  groups.map((group) => ({
    key: group.id,
    id: group.id,
    runnerId: group.runner?.id ?? null,
    projectIds: group.projects.map((project) => project.id),
    eligibleRunnerIds: [...group.eligibleRunnerIds],
    state: group.state,
    reason: group.reason,
    projectKeys: Object.fromEntries(group.projects.map((project) => [project.id, project.key])),
  }))

const bodyOf = (groups: readonly DraftGroup[]): ReplaceRunnerGroupsInput => ({
  groups: groups.map((group) => ({
    ...(group.id === undefined ? {} : { id: group.id }),
    runnerId: group.runnerId,
    projectIds: group.projectIds,
  })),
})

export type RunnerGroupsBlockProps = {
  intentId: string
  canEdit: boolean
  projects: readonly ProjectRef[]
  title: string
}

export const RunnerGroupsBlock = ({
  intentId,
  canEdit,
  projects,
  title,
}: RunnerGroupsBlockProps) => {
  const { t } = useTranslation()
  const groups = useRunnerGroups(intentId)
  const runnerList = useRunnerList()
  const replace = useReplaceRunnerGroups(intentId)
  const continueOnAuto = useContinueOnAuto(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [draft, setDraft] = useState<DraftGroup[]>(() => draftOf(groups.data?.groups ?? []))
  const [splitKey, setSplitKey] = useState<string | null>(null)
  const [splitChecked, setSplitChecked] = useState<Record<string, boolean>>({})
  const nextKey = useRef(1)
  const lastSignature = useRef<string | null>(null)
  const signature = JSON.stringify(groups.data?.groups ?? [])

  useEffect(() => {
    if (groups.data === undefined) return
    if (lastSignature.current === signature) return
    lastSignature.current = signature
    setDraft(draftOf(groups.data.groups))
  }, [signature, groups.data])

  const runnerName = (runnerId: string | null): string | null => {
    if (runnerId === null) return null
    return runnerList.data?.items.find((runner) => runner.id === runnerId)?.name ?? runnerId
  }
  const projectKey = (group: DraftGroup, projectId: string): string =>
    group.projectKeys[projectId] ??
    projects.find((project) => project.id === projectId)?.key ??
    projectId

  const serverBody = JSON.stringify(bodyOf(draftOf(groups.data?.groups ?? [])))
  const dirty = groups.data !== undefined && JSON.stringify(bodyOf(draft)) !== serverBody

  const updateGroup = (key: string, change: (group: DraftGroup) => DraftGroup) => {
    setDraft((current) => current.map((group) => (group.key === key ? change(group) : group)))
  }

  const splitGroup = draft.find((group) => group.key === splitKey)
  const splitProjects = splitGroup?.projectIds ?? []
  const splitStays = splitProjects.filter((projectId) => splitChecked[projectId] === true)
  const splitMoves = splitProjects.filter((projectId) => splitChecked[projectId] !== true)

  const openSplit = (group: DraftGroup) => {
    setSplitChecked(Object.fromEntries(group.projectIds.map((projectId) => [projectId, true])))
    setSplitKey(group.key)
  }

  const confirmSplit = () => {
    if (splitGroup === undefined || splitStays.length === 0 || splitMoves.length === 0) return
    const newKey = `new-${String(nextKey.current)}`
    nextKey.current += 1
    setDraft((current) => {
      const index = current.findIndex((group) => group.key === splitGroup.key)
      const original: DraftGroup = { ...current[index]!, projectIds: splitStays }
      const created: DraftGroup = {
        key: newKey,
        runnerId: null,
        projectIds: splitMoves,
        eligibleRunnerIds: [...splitGroup.eligibleRunnerIds],
        state: "auto",
        reason: null,
        projectKeys: { ...splitGroup.projectKeys },
      }
      const next = [...current]
      next.splice(index + 1, 0, created)
      next[index] = original
      return next
    })
    setSplitKey(null)
  }

  const eligibleForUnion = (left: DraftGroup, right: DraftGroup): string[] =>
    left.eligibleRunnerIds.filter((runnerId) => right.eligibleRunnerIds.includes(runnerId))

  const mergeTarget = (left: DraftGroup, right: DraftGroup): string | null => {
    if (left.runnerId === null && right.runnerId === null) return null
    const pinned = left.runnerId ?? right.runnerId
    if (pinned === null) return null
    if (left.runnerId !== null && right.runnerId !== null && left.runnerId !== right.runnerId) {
      return null
    }
    return eligibleForUnion(left, right).includes(pinned) ? pinned : null
  }

  const canMerge = (left: DraftGroup, right: DraftGroup): boolean =>
    left.runnerId === null && right.runnerId === null
      ? true
      : mergeTarget(left, right) !== null

  const mergeGroups = (left: DraftGroup, right: DraftGroup) => {
    const pinned = mergeTarget(left, right)
    setDraft((current) => {
      const index = current.findIndex((group) => group.key === left.key)
      const merged: DraftGroup = {
        ...left,
        runnerId: pinned,
        projectIds: [...left.projectIds, ...right.projectIds],
        eligibleRunnerIds: eligibleForUnion(left, right),
        state: pinned === null ? "auto" : "pinned",
        reason: null,
      }
      return current
        .map((group, position) => (position === index ? merged : group))
        .filter((group) => group.key !== right.key)
    })
  }

  const moveProject = (from: DraftGroup, to: DraftGroup, projectId: string) => {
    setDraft((current) =>
      current
        .map((group) => {
          if (group.key === from.key) {
            return { ...group, projectIds: group.projectIds.filter((id) => id !== projectId) }
          }
          if (group.key === to.key) {
            const eligibleRunnerIds = group.eligibleRunnerIds.filter((runnerId) =>
              from.eligibleRunnerIds.includes(runnerId),
            )
            const pinned = group.runnerId !== null && eligibleRunnerIds.includes(group.runnerId)
            return {
              ...group,
              projectIds: [...group.projectIds, projectId],
              eligibleRunnerIds,
              runnerId: pinned ? group.runnerId : null,
              state: pinned ? group.state : "auto",
              reason: pinned ? group.reason : null,
            }
          }
          return group
        })
        .filter((group) => group.projectIds.length > 0),
    )
  }

  const save = () => {
    replace.mutate(bodyOf(draft))
  }

  const runnerOptions = (group: DraftGroup) => [
    { value: "auto", label: t("intentScreen.groups.auto") },
    ...group.eligibleRunnerIds.map((runnerId) => ({
      value: runnerId,
      label: runnerName(runnerId) ?? runnerId,
    })),
  ]

  return (
    <section className="p-intent-groups" aria-labelledby="intent-groups-title">
      <h3 id="intent-groups-title" className="p-intent-groups__title">
        {title}
      </h3>
      {groups.isPending ? <p role="status">{t("common.loading")}</p> : null}
      {groups.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(groups.error)}
        </p>
      ) : null}
      {groups.data !== undefined && draft.length === 0 ? (
        <p className="muted">{t("intentScreen.groups.empty")}</p>
      ) : null}
      <ul className="p-intent-groups__list">
        {draft.map((group, index) => {
          const next = draft[index + 1]
          const waiting = group.state === "waiting" && group.reason !== null
          const runnerNameValue = runnerName(group.runnerId)
          return (
            <li key={group.key} className="p-intent-group">
              <div className="p-intent-group__head">
                <span className="badge">
                  {group.runnerId === null
                    ? t("intentScreen.groups.auto")
                    : (runnerNameValue ?? group.runnerId)}
                </span>
                {canEdit ? (
                  <Combobox
                    label={t("intentScreen.groups.pin")}
                    options={runnerOptions(group)}
                    value={group.runnerId ?? "auto"}
                    onChange={(value) => {
                      updateGroup(group.key, (current) => ({
                        ...current,
                        runnerId: value === "auto" ? null : value,
                        state: value === "auto" ? "auto" : "pinned",
                        reason: null,
                      }))
                    }}
                    searchPlaceholder={t("intentScreen.groups.searchRunner")}
                    emptyText={t("intentScreen.groups.noRunnerOption")}
                  />
                ) : null}
              </div>
              <ul className="p-intent-group__projects">
                {group.projectIds.map((projectId) => (
                  <li key={projectId} className="p-intent-group__project">
                    <code>{projectKey(group, projectId)}</code>
                    {canEdit && draft.length > 1 ? (
                      <Menu
                        label={t("intentScreen.groups.move")}
                        items={draft
                          .filter((target) => target.key !== group.key)
                          .map((target) => ({
                            id: target.key,
                            label:
                              runnerName(target.runnerId) ??
                              t("intentScreen.groups.auto"),
                            onSelect: () => {
                              moveProject(group, target, projectId)
                            },
                          }))}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              {waiting && group.reason !== null ? (
                <p className="p-intent-group__reason" role="status">
                  {t(runnerGroupReasonKey(group.reason), {
                    name: runnerNameValue ?? "",
                    projectKey:
                      group.projectIds
                        .map((projectId) => projectKey(group, projectId))
                        .find(
                          (key) =>
                            runnerList.data?.items.find(
                              (runner) => runner.id === group.runnerId,
                            )?.projectKeys.includes(key) !== true,
                        ) ?? projectKey(group, group.projectIds[0] ?? ""),
                  })}
                </p>
              ) : null}
              {canEdit ? (
                <div className="p-intent-group__actions">
                  {waiting && group.id !== undefined ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={continueOnAuto.isPending}
                      onClick={() => {
                        continueOnAuto.mutate(group.id ?? "")
                      }}
                    >
                      {t("intentScreen.groups.continueOnAuto")}
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="sm" onClick={() => openSplit(group)}>
                    {t("intentScreen.groups.split")}
                  </Button>
                  {next === undefined ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!canMerge(group, next)}
                      onClick={() => {
                        mergeGroups(group, next)
                      }}
                    >
                      {t("intentScreen.groups.mergeNext")}
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {canEdit ? (
        <div className="p-screen__actions">
          <Button
            variant="primary"
            size="sm"
            disabled={!dirty || replace.isPending}
            loading={replace.isPending}
            onClick={save}
          >
            {t("intentScreen.groups.save")}
          </Button>
        </div>
      ) : (
        <p className="hint">{t("intentScreen.viewer")}</p>
      )}
      {replace.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(replace.error)}
        </p>
      ) : null}
      {continueOnAuto.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(continueOnAuto.error)}
        </p>
      ) : null}
      <Dialog
        open={splitGroup !== undefined}
        onOpenChange={(open) => {
          if (!open) setSplitKey(null)
        }}
        title={t("intentScreen.groups.splitTitle")}
        closeLabel={t("common.close")}
        footer={
          <div className="p-screen__actions">
            <Button
              variant="primary"
              disabled={splitStays.length === 0 || splitMoves.length === 0}
              onClick={confirmSplit}
            >
              {t("intentScreen.groups.splitConfirm")}
            </Button>
            <Button variant="ghost" onClick={() => setSplitKey(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        }
      >
        <p className="muted">{t("intentScreen.groups.splitHint")}</p>
        {splitProjects.map((projectId) => (
          <Checkbox
            key={projectId}
            checked={splitChecked[projectId] === true}
            onChange={(checked) => {
              setSplitChecked((current) => ({ ...current, [projectId]: checked }))
            }}
            label={
              splitGroup === undefined ? projectId : projectKey(splitGroup, projectId)
            }
          />
        ))}
      </Dialog>
    </section>
  )
}
