import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Tooltip } from "../../ui/primitives"
import { NAV_SECTIONS, visibleSections } from "./navigation"

export const Rail = ({ isAdmin }: { isAdmin: boolean }) => {
  const { t } = useTranslation()

  return (
    <nav className="p-shell__rail" aria-label={t("nav.primary")}>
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
    </nav>
  )
}
