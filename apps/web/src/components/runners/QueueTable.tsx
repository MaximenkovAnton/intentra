import type { QueueView } from "@intentra/contracts"
import { useTranslation } from "react-i18next"
import { formatDuration } from "../../i18n/format"
import { Button, DataTable } from "../../ui/primitives"

export type QueueTableProps = {
  view: QueueView
  project?: string
  canConnect: boolean
  onConnectProject: () => void
}

export const QueueTable = ({ view, project, canConnect, onConnectProject }: QueueTableProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const projects =
    project === undefined
      ? view.projects
      : view.projects.filter((entry) => entry.projectKey === project)
  const columns = [
    { key: "position", label: t("runners.queue.position") },
    { key: "reason", label: t("runners.queue.reason") },
    { key: "wait", label: t("runners.queue.wait") },
    { key: "lane", label: t("runners.queue.lane") },
  ]

  return (
    <section className="p-screen__section" aria-labelledby="runners-queue-title">
      <h2 id="runners-queue-title" className="p-screen__section-title">
        {t("runners.queue.title")}
      </h2>
      {projects.length === 0 ? (
        <p className="p-screen__meta">{t("runners.queue.empty")}</p>
      ) : (
        projects.map((entry) => {
          const needsRunner =
            entry.items.length > 0 && entry.items.every((item) => item.reason === "no_runner")
          return (
            <section
              className="p-screen__section"
              key={entry.projectKey}
              aria-labelledby={`runners-queue-${entry.projectKey}`}
            >
              <div className="p-screen__inline">
                <h3 id={`runners-queue-${entry.projectKey}`} className="p-card__title">
                  {entry.projectName}
                </h3>
                <span className="p-screen__meta">{entry.projectKey}</span>
              </div>
              {needsRunner ? (
                <div className="p-screen__inline">
                  <span>{t("intentScreen.acceptance.noRunner", { key: entry.projectKey })}</span>
                  {canConnect ? (
                    <Button size="sm" onClick={onConnectProject}>
                      {t("runners.connect")}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <DataTable
                caption={t("runners.queue.caption", { project: entry.projectName })}
                columns={columns}
                rows={entry.items.map((item) => ({
                  id: item.jobId,
                  position: item.position,
                  reason: t(`intentScreen.queue.reasons.${item.reason}`),
                  wait:
                    item.wait === null
                      ? t("runners.queue.waitUnknown")
                      : t("runners.queue.waitRange", {
                          min: formatDuration(item.wait.minMs, locale),
                          max: formatDuration(item.wait.maxMs, locale),
                        }),
                  lane: t(`runners.queue.lanes.${item.lane}`),
                }))}
                getRowKey={(row) => String(row.id)}
              />
            </section>
          )
        })
      )}
    </section>
  )
}
