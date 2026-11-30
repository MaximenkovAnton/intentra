import { useSearch } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useProject } from "../api/queries"
import { Breadcrumbs } from "../ui/primitives"
import { MemoryPage } from "./MemoryPage"
import { ProjectMemoryPage } from "./ProjectMemoryPage"

const ProjectMemorySurface = ({ project }: { project: string }) => {
  const { t } = useTranslation()
  const projectQuery = useProject(project)
  const projectName = projectQuery.data?.name ?? project

  return (
    <section className="page" aria-labelledby="memory-title">
      <Breadcrumbs
        label={t("memory.breadcrumbs.label")}
        items={[{ label: t("memory.title"), href: "/memory" }, { label: projectName }]}
      />
      <header>
        <h1 id="memory-title">{projectName}</h1>
        <p className="page__subtitle">{t("memorySurface.subtitle")}</p>
      </header>
      <ProjectMemoryPage projectKey={project} />
    </section>
  )
}

export const MemorySurfacePage = () => {
  const search = useSearch({ strict: false }) as { project?: string }

  if (search.project === undefined) return <MemoryPage />
  return <ProjectMemorySurface project={search.project} />
}
