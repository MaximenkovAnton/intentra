import { useTranslation } from "react-i18next"
import type { RunnerSummary } from "../api/types"
import { formatDateTime } from "../i18n/format"
import { Badge, DataTable } from "../ui/primitives"
import { runnerDisplayStatus, runnerTone } from "../ui/status"

export type ProjectRunnersTableProps = {
  projectKey: string
  runners: readonly RunnerSummary[]
}

export const ProjectRunnersTable = ({ projectKey, runners }: ProjectRunnersTableProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"

  return (
    <DataTable
      caption={t("projects.settings.runnersTableCaption", { key: projectKey })}
      columns={[
        { key: "name", label: t("runners.name") },
        { key: "owner", label: t("runners.owner") },
        { key: "status", label: t("runners.status") },
        { key: "lastSeen", label: t("runners.lastSeen") },
      ]}
      rows={runners.map((runner) => {
        const status = runnerDisplayStatus(runner)
        return {
          id: runner.id,
          name: runner.name,
          owner: runner.ownerName,
          status: <Badge tone={runnerTone(status)}>{t(`runners.statuses.${status}`)}</Badge>,
          lastSeen:
            runner.lastSeenAt === null
              ? t("runners.never")
              : formatDateTime(runner.lastSeenAt, locale),
        }
      })}
      getRowKey={(row) => String(row.id)}
    />
  )
}
