import { useSearch } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { MemoryPage } from "./MemoryPage"
import { ProjectMemoryPage } from "./ProjectMemoryPage"

export const MemorySurfacePage = () => {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as { project?: string }
  const project = search.project

  if (project === undefined) return <MemoryPage />

  return (
    <section className="page" aria-labelledby="memory-title">
      <header>
        <h1 id="memory-title">{t("nav.memory")}</h1>
        <p className="page__subtitle">{t("memorySurface.subtitle")}</p>
      </header>
      <ProjectMemoryPage projectKey={project} />
    </section>
  )
}
