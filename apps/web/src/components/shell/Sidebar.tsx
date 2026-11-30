import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { BrandLockup } from "../../ui/brand"
import { PlusIcon } from "../../ui/icons"
import { Button } from "../../ui/primitives"
import { NAV_SECTIONS, visibleSections } from "./navigation"

type SidebarProps = {
  onNewIntent: () => void
  isAdmin: boolean
}

export const Sidebar = ({ onNewIntent, isAdmin }: SidebarProps) => {
  const { t } = useTranslation()

  return (
    <aside className="p-shell__sidebar">
      <Link className="p-shell__brand" to="/overview" aria-label={t("app.name")}>
        <BrandLockup />
      </Link>
      <nav aria-label={t("nav.primary")}>
        <ul className="p-nav">
          {visibleSections(NAV_SECTIONS, isAdmin).map((section) => (
            <li key={section.to}>
              <Link
                to={section.to}
                className="p-nav__link"
                activeProps={{ "aria-current": "page" }}
              >
                <section.Icon />
                {t(section.labelKey)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="p-shell__action">
        <Button size="sm" icon={<PlusIcon />} onClick={onNewIntent}>
          {t("shell.newIntent")}
        </Button>
      </div>
    </aside>
  )
}
