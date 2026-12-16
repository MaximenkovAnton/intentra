import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Logo } from "../../ui/brand"
import { PlusIcon, SettingsIcon } from "../../ui/icons"
import { Avatar, initialsOf, Tooltip } from "../../ui/primitives"
import { RAIL_SECTIONS, visibleSections } from "./navigation"
import { WorkspaceSwitcherHost } from "./WorkspaceSwitcherHost"

type RailProps = {
  onNewIntent: () => void
  isAdmin: boolean
  accountName?: string
}

export const Rail = ({ onNewIntent, isAdmin, accountName }: RailProps) => {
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
        {visibleSections(RAIL_SECTIONS, isAdmin).map((section) => (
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
      <div className="p-shell__rail-bottom">
        <WorkspaceSwitcherHost />
        <Tooltip content={t("nav.settings")}>
          <Link
            to="/settings"
            className="p-rail-nav__link"
            aria-label={t("nav.settings")}
            activeProps={{ "aria-current": "page" }}
          >
            <SettingsIcon />
          </Link>
        </Tooltip>
        {accountName === undefined ? null : (
          <Tooltip content={accountName}>
            <Link
              to="/settings"
              className="p-shell__rail-account"
              aria-label={`${initialsOf(accountName)} — ${t("shell.account", { name: accountName })}`}
            >
              <Avatar name={accountName} size="sm" decorative />
            </Link>
          </Tooltip>
        )}
      </div>
    </nav>
  )
}
