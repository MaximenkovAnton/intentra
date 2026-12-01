import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { RunnerSummary } from "../api/types"

export type RunnerOwnerGroupsProps = {
  items: readonly RunnerSummary[]
  currentUserId: string | undefined
  renderRunner: (runner: RunnerSummary) => ReactNode
}

const onlineRank = (status: RunnerSummary["status"]): number => (status === "online" ? 0 : 1)

const compareRunners = (locale: string) => (left: RunnerSummary, right: RunnerSummary): number =>
  onlineRank(left.status) - onlineRank(right.status) || left.name.localeCompare(right.name, locale)

type OwnerGroup = {
  readonly ownerUserId: string
  readonly own: boolean
  readonly ownerName: string
  readonly runners: readonly RunnerSummary[]
}

const groupsOf = (
  items: readonly RunnerSummary[],
  currentUserId: string | undefined,
  locale: string,
): readonly OwnerGroup[] => {
  const byOwner = new Map<string, RunnerSummary[]>()
  for (const runner of items) {
    if (runner.revokedAt !== null) continue
    const existing = byOwner.get(runner.ownerUserId)
    if (existing === undefined) byOwner.set(runner.ownerUserId, [runner])
    else existing.push(runner)
  }
  return [...byOwner.entries()]
    .map(([ownerUserId, runners]) => ({
      ownerUserId,
      own: ownerUserId === currentUserId,
      ownerName: runners[0]?.ownerName ?? "",
      runners: [...runners].sort(compareRunners(locale)),
    }))
    .sort((left, right) =>
      left.own === right.own
        ? left.ownerName.localeCompare(right.ownerName, locale)
        : left.own
          ? -1
          : 1,
    )
}

export const RunnerOwnerGroups = ({
  items,
  currentUserId,
  renderRunner,
}: RunnerOwnerGroupsProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const groups = groupsOf(items, currentUserId, locale)
  const revoked = items.filter((runner) => runner.revokedAt !== null)

  return (
    <div className="runner-owner-groups">
      {groups.map((group) => (
        <section className="runner-owner-group" key={group.ownerUserId}>
          <h2 className="runner-owner-group__title">
            {group.own ? t("runners.ownerGroup.you") : group.ownerName}
          </h2>
          <div className="p-screen__cards">{group.runners.map((runner) => renderRunner(runner))}</div>
        </section>
      ))}
      {revoked.length === 0 ? null : (
        <details className="runner-revoked">
          <summary>{t("runners.revoked.title")}</summary>
          <p className="p-screen__meta">{t("runners.revoked.hint")}</p>
          <div className="p-screen__cards">{revoked.map((runner) => renderRunner(runner))}</div>
        </details>
      )}
    </div>
  )
}
