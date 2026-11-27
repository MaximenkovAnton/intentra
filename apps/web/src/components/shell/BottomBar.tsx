import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { MenuIcon } from "../../ui/icons"
import { MOBILE_SECTIONS } from "./navigation"

type BottomBarProps = {
  onOpenMore: () => void
}

export const BottomBar = ({ onOpenMore }: BottomBarProps) => {
  const { t } = useTranslation()

  return (
    <nav className="p-shell__bottom" aria-label={t("nav.primary")}>
      <ul className="p-bottom-nav">
        {MOBILE_SECTIONS.map((section) => (
          <li key={section.to}>
            <Link
              to={section.to}
              className="p-bottom-nav__link"
              activeProps={{ "aria-current": "page" }}
            >
              <section.Icon />
              <span>{t(section.labelKey)}</span>
            </Link>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="p-bottom-nav__link"
            aria-label={t("more.open")}
            aria-haspopup="dialog"
            onClick={onOpenMore}
          >
            <MenuIcon />
            <span>{t("nav.more")}</span>
          </button>
        </li>
      </ul>
    </nav>
  )
}
