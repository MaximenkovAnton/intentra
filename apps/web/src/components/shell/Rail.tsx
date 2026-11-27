import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { MemoryIcon, ProjectIcon, RunnerIcon, SettingsIcon } from "../../ui/icons"

export const Rail = () => {
  const { t } = useTranslation()

  return (
    <nav className="p-shell__rail" aria-label={t("nav.primary")}>
      <ul className="p-rail-nav">
        <li>
          <Link
            to="/projects"
            className="p-rail-nav__link"
            activeProps={{ "aria-current": "page" }}
          >
            <ProjectIcon />
            <span className="p-visually-hidden">{t("nav.projects")}</span>
          </Link>
        </li>
        <li>
          <Link to="/runners" className="p-rail-nav__link" activeProps={{ "aria-current": "page" }}>
            <RunnerIcon />
            <span className="p-visually-hidden">{t("nav.runners")}</span>
          </Link>
        </li>
        <li>
          <Link to="/memory" className="p-rail-nav__link" activeProps={{ "aria-current": "page" }}>
            <MemoryIcon />
            <span className="p-visually-hidden">{t("nav.memory")}</span>
          </Link>
        </li>
        <li>
          <Link to="/settings" className="p-rail-nav__link" activeProps={{ "aria-current": "page" }}>
            <SettingsIcon />
            <span className="p-visually-hidden">{t("nav.settings")}</span>
          </Link>
        </li>
      </ul>
    </nav>
  )
}
