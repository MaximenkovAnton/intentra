import { Link, useSearch } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useProjectEvents } from "../api/events"
import { useProjects } from "../api/queries"
import { ProjectIntentsPage } from "./ProjectIntentsPage"

export const IntentsSurfacePage = () => {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as { project?: string }
  const projects = useProjects()
  const project = search.project
  useProjectEvents(project ?? null)

  if (project !== undefined) {
    return (
      <section className="page" aria-labelledby="intents-title">
        <header>
          <h1 id="intents-title">{t("nav.intents")}</h1>
          <p className="page__subtitle">{t("intents.subtitle", { key: project })}</p>
        </header>
        <ProjectIntentsPage projectKey={project} />
      </section>
    )
  }

  return (
    <section className="page" aria-labelledby="intents-title">
      <header>
        <h1 id="intents-title">{t("nav.intents")}</h1>
        <p className="page__subtitle">{t("intentsSurface.subtitle")}</p>
      </header>
      <p className="hint">{t("intentsSurface.chooseProject")}</p>
      {projects.status === "pending" ? <p role="status">{t("common.loading")}</p> : null}
      {projects.status === "success" ? (
        <ul className="card-list">
          {projects.data.items.map((item) => (
            <li key={item.id} className="card">
              <h2 className="card__title">{item.name}</h2>
              <p className="muted">{item.key}</p>
              <Link className="button" to="/intents" search={{ project: item.key }}>
                {t("intents.open")}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
