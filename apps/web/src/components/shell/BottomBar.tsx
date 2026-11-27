import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { MemoryIcon, ProjectIcon, RunnerIcon, SettingsIcon } from "../../ui/icons"

export const BottomBar = () => {
  const { t } = useTranslation()

  return (
    <nav className="p-shell__bottom" aria-label={t("nav.primary")}>
      <ul className="p-bottom-nav">
        <li>
          <Link
            to="/projects"
            className="p-bottom-nav__link"
            activeProps={{ "aria-current": "page" }}
          >
            <ProjectIcon />
            <span>{t("nav.projects")}</span>
          </Link>
        </li>
        <li>
          <Link to="/runners" className="p-bottom-nav__link" activeProps={{ "aria-current": "page" }}>
            <RunnerIcon />
            <span>{t("nav.runners")}</span>
          </Link>
        </li>
        <li>
          <Link to="/memory" className="p-bottom-nav__link" activeProps={{ "aria-current": "page" }}>
            <MemoryIcon />
            <span>{t("nav.memory")}</span>
          </Link>
        </li>
        <li>
          <Link to="/settings" className="p-bottom-nav__link" activeProps={{ "aria-current": "page" }}>
            <SettingsIcon />
            <span>{t("nav.settings")}</span>
          </Link>
        </li>
      </ul>
    </nav>
  )
}
