import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { BrandLockup } from "../../ui/brand"
import { PlusIcon } from "../../ui/icons"
import { Button, CountBadge } from "../../ui/primitives"
import { countForSection, NAV_SECTIONS, visibleSections } from "./navigation"
import { ShellLiveFooter } from "./ShellLiveFooter"
import { EMPTY_NAV_COUNTS } from "./useNavCounts"
import type { NavCounts } from "./useNavCounts"
import { WorkspaceSwitcherHost } from "./WorkspaceSwitcherHost"

type SidebarProps = {
  onNewIntent: () => void
  isAdmin: boolean
  counts?: NavCounts
}

export const Sidebar = ({ onNewIntent, isAdmin, counts }: SidebarProps) => {
  const { t } = useTranslation()
  const navCounts = counts ?? EMPTY_NAV_COUNTS

  return (
    <aside className="p-shell__sidebar">
      <Link className="p-shell__brand" to="/work" aria-label={t("app.name")}>
        <BrandLockup />
      </Link>
      <div className="p-shell__action">
        <Button size="sm" icon={<PlusIcon />} onClick={onNewIntent}>
          {t("shell.newIntent")}
        </Button>
      </div>
      <nav aria-label={t("nav.primary")}>
        <ul className="p-nav">
          {visibleSections(NAV_SECTIONS, isAdmin).map((section) => {
            const count = countForSection(section.to, navCounts)
            return (
              <li key={section.to}>
                <Link
                  to={section.to}
                  className="p-nav__link"
                  activeProps={{ "aria-current": "page" }}
                >
                  <section.Icon />
                  <span className="p-nav__label">{t(section.labelKey)}</span>
                  {count > 0 ? (
                    <>
                      {" "}
                      <CountBadge count={count} />
                    </>
                  ) : null}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <div className="p-shell__sidebar-bottom">
        <WorkspaceSwitcherHost />
        <ShellLiveFooter
          onlineRunners={navCounts.onlineRunners}
          totalRunners={navCounts.totalRunners}
        />
      </div>
    </aside>
  )
}
