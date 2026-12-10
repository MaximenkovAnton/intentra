import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Logo } from "../../ui/brand"
import { PlusIcon } from "../../ui/icons"
import { Tooltip } from "../../ui/primitives"
import { NAV_SECTIONS, visibleSections } from "./navigation"
import { WorkspaceSwitcherHost } from "./WorkspaceSwitcherHost"

type RailProps = {
  onNewIntent: () => void
  isAdmin: boolean
}

export const Rail = ({ onNewIntent, isAdmin }: RailProps) => {
  const { t } = useTranslation()

  return (
    <nav className="p-shell__rail" aria-label={t("nav.primary")}>
      <Link className="p-shell__rail-brand" to="/work" aria-label={t("app.name")}>
        <Logo />
      </Link>
      <Tooltip content={t("shell.newIntent")}>
        <button
          type="button"
          className="p-shell__rail-action"
          aria-label={t("shell.newIntent")}
          onClick={onNewIntent}
        >
          <PlusIcon />
        </button>
      </Tooltip>
      <ul className="p-rail-nav">
        {visibleSections(NAV_SECTIONS, isAdmin).map((section) => (
          <li key={section.to}>
            <Tooltip content={t(section.labelKey)}>
              <Link
                to={section.to}
                className="p-rail-nav__link"
                aria-label={t(section.labelKey)}
                activeProps={{ "aria-current": "page" }}
              >
                <section.Icon />
              </Link>
            </Tooltip>
          </li>
        ))}
      </ul>
      <WorkspaceSwitcherHost />
    </nav>
  )
}
