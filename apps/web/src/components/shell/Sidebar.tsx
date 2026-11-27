import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { MemoryIcon, ProjectIcon, RunnerIcon, SettingsIcon } from "../../ui/icons"
import { ProjectSwitcher } from "./ProjectSwitcher"
import type { ProjectRole, ProjectSummary } from "./ProjectSwitcher"

type SidebarProps = {
  projects: ProjectSummary[]
  currentKey?: string
  currentName?: string
  role: ProjectRole
}

export const Sidebar = ({ projects, currentKey, currentName, role }: SidebarProps) => {
  const { t } = useTranslation()

  return (
    <aside className="p-shell__sidebar">
      <span className="p-shell__wordmark">{t("app.name")}</span>
      <ProjectSwitcher
        projects={projects}
        currentKey={currentKey}
        currentName={currentName}
        role={role}
      />
      <nav aria-label={t("nav.primary")}>
        <ul className="p-nav">
          <li>
            <Link
              to="/projects"
              className="p-nav__link"
              activeProps={{ "aria-current": "page" }}
            >
              <ProjectIcon />
              {t("nav.projects")}
            </Link>
          </li>
          <li>
            <Link to="/runners" className="p-nav__link" activeProps={{ "aria-current": "page" }}>
              <RunnerIcon />
              {t("nav.runners")}
            </Link>
          </li>
          <li>
            <Link to="/memory" className="p-nav__link" activeProps={{ "aria-current": "page" }}>
              <MemoryIcon />
              {t("nav.memory")}
            </Link>
          </li>
          <li>
            <Link to="/settings" className="p-nav__link" activeProps={{ "aria-current": "page" }}>
              <SettingsIcon />
              {t("nav.settings")}
            </Link>
          </li>
        </ul>
      </nav>
    </aside>
  )
}
