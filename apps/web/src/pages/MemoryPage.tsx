import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useProjects } from "../api/queries"
import { IntentRow } from "../components/intent/IntentRow"
import { Banner } from "../ui/primitives"

export const MemoryPage = () => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  const projects = useProjects()

  return (
    <section className="page" aria-labelledby="memory-title">
      <header>
        <h1 id="memory-title">{t("memory.title")}</h1>
        <p className="page__subtitle">{t("memory.subtitle")}</p>
      </header>
      {projects.status === "pending" ? <p role="status">{t("common.loading")}</p> : null}
      {projects.isError && projects.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
      {projects.status === "error" && projects.data === undefined ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(projects.error)}
        </p>
      ) : null}
      {projects.data !== undefined ? (
        projects.data.items.length === 0 ? (
          <p className="muted">{t("memory.chooseProject")}</p>
        ) : (
          <>
            <p className="hint">{t("memory.chooseProject")}</p>
            <div className="p-intent-row-list">
              {projects.data.items.map((project) => (
                <IntentRow
                  key={project.id}
                  title={project.name}
                  subtitle={project.key}
                  titleLink={
                    <Link
                      className="p-intent-row__title"
                      to="/memory"
                      search={{ project: project.key }}
                    >
                      {project.name}
                    </Link>
                  }
                  hasChildren={false}
                />
              ))}
            </div>
          </>
        )
      ) : null}
    </section>
  )
}
