import { useTranslation } from "react-i18next"
import type { WorkView } from "@intentra/contracts"
import { PlusIcon } from "../../ui/icons"
import { Button } from "../../ui/primitives/Button"
import { workspaceMarkOf } from "../../pages/workHome"
import type { HeaderStatus } from "../../pages/workHome"
import { pluralCategory } from "../../i18n/plural"

type WorkHeaderProps = {
  workspace: WorkView["workspace"] | null
  status: HeaderStatus | null
  projectFilterLabel: string
  canCreate: boolean
  onCreate: () => void
}

export const WorkHeader = ({
  workspace,
  status,
  projectFilterLabel,
  canCreate,
  onCreate,
}: WorkHeaderProps) => {
  const { t } = useTranslation()
  const projectCount = workspace?.projectCount ?? 0
  const workspaceLabel =
    workspace === null
      ? null
      : t("work.header.workspace", {
          name: workspace.name,
          projects: t(`work.count.projects.${pluralCategory(projectCount)}`, {
            count: projectCount,
          }),
        })
  const statusParts: string[] = []
  if (status !== null && status.questions > 0) {
    statusParts.push(
      t(`work.header.questions.${pluralCategory(status.questions)}`, {
        count: status.questions,
      }),
    )
  } else if (status !== null && status.acceptance > 0) {
    statusParts.push(
      t(`work.header.acceptance.${pluralCategory(status.acceptance)}`, {
        count: status.acceptance,
      }),
    )
  }
  if (status !== null && status.freeRunners > 0) {
    statusParts.push(
      t(`work.header.freeRunners.${pluralCategory(status.freeRunners)}`, {
        count: status.freeRunners,
      }),
    )
  }
  const statusLabel =
    statusParts.length > 0 ? statusParts.join(" · ") : t("work.header.quiet")

  return (
    <header className="p-work__header">
      <div className="p-work__heading">
        <h1>{t("titles.work")}</h1>
        {workspace === null || workspaceLabel === null ? null : (
          <p className="p-work__context">
            <span className="p-work__context-mark" aria-hidden="true">
              {workspaceMarkOf(workspace.name)}
            </span>
            <span>{workspaceLabel}</span>
          </p>
        )}
        <p className="p-work__status">{statusLabel}</p>
        <p className="p-work__meta">
          {t("work.header.filter", { project: projectFilterLabel })}
        </p>
      </div>
      {canCreate ? (
        <div className="p-work__actions">
          <Button size="sm" icon={<PlusIcon />} onClick={onCreate}>
            {t("work.header.create")}
          </Button>
        </div>
      ) : null}
    </header>
  )
}
