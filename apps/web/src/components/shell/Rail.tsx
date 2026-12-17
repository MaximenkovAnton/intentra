import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { pluralCategory } from "../../i18n/plural"
import { Logo } from "../../ui/brand"
import { PlusIcon, SettingsIcon } from "../../ui/icons"
import { Avatar, CountBadge, initialsOf, Tooltip } from "../../ui/primitives"
import { countForSection, RAIL_SECTIONS, visibleSections } from "./navigation"
import { EMPTY_NAV_COUNTS } from "./useNavCounts"
import type { NavCounts } from "./useNavCounts"
import { WorkspaceSwitcherHost } from "./WorkspaceSwitcherHost"

type RailProps = {
  onNewIntent: () => void
  isAdmin: boolean
  accountName?: string
  counts?: NavCounts
}

export const Rail = ({ onNewIntent, isAdmin, accountName, counts }: RailProps) => {
  const { t } = useTranslation()
  const navCounts = counts ?? EMPTY_NAV_COUNTS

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
        {visibleSections(RAIL_SECTIONS, isAdmin).map((section) => {
          const count = countForSection(section.to, navCounts)
          const label =
            count > 0
              ? t(`nav.countLabel.${pluralCategory(count)}`, {
                  label: t(section.labelKey),
                  count,
                })
              : t(section.labelKey)
          return (
            <li key={section.to}>
              <Tooltip content={label}>
                <Link
                  to={section.to}
                  className="p-rail-nav__link"
                  aria-label={label}
                  activeProps={{ "aria-current": "page" }}
                >
                  <section.Icon />
                  <CountBadge count={count} />
                </Link>
              </Tooltip>
            </li>
          )
        })}
      </ul>
      <div className="p-shell__rail-bottom">
        <WorkspaceSwitcherHost showTriggerTitle />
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
