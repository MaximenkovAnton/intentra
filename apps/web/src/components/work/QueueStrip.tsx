import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { QueueView } from "@intentra/contracts"

type QueueStripProps = {
  queue: QueueView
  visible: boolean
}

export const QueueStrip = ({ queue, visible }: QueueStripProps) => {
  const { t } = useTranslation()
  if (!visible) return null

  return (
    <section className="p-work-queue" aria-labelledby="work-queue-title">
      <div className="p-work-queue__head">
        <h2 id="work-queue-title" className="p-work-queue__title">
          {t("work.queue.title")}
        </h2>
        <Link className="p-work-queue__link" to="/runners">
          {t("work.queue.open")}
        </Link>
      </div>
      {queue.projects.length === 0 ? (
        <p className="p-work-queue__empty">{t("work.queue.empty")}</p>
      ) : (
        <ul className="p-work-queue__projects">
          {queue.projects.map((project) => (
            <li key={project.projectKey} className="p-work-queue__project">
              {t("work.queue.project", {
                project: project.projectKey,
                queued: project.queued,
                active: project.active,
              })}
            </li>
          ))}
        </ul>
      )}
      <p className="p-work-queue__slots">
        {t("work.queue.slots", {
          free: queue.totals.free,
          capacity: queue.totals.capacity,
          reserved: queue.totals.reserved,
        })}
      </p>
      <p className="p-work-queue__legend">{t("work.queue.legend")}</p>
      <p className="p-work-queue__promise">{t("work.queue.promise")}</p>
    </section>
  )
}
