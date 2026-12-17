import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { MenuIcon } from "../../ui/icons"
import { CountBadge } from "../../ui/primitives"
import { countForSection, MOBILE_SECTIONS } from "./navigation"
import { EMPTY_NAV_COUNTS } from "./useNavCounts"
import type { NavCounts } from "./useNavCounts"

type BottomBarProps = {
  onOpenMore: () => void
  counts?: NavCounts
}

export const BottomBar = ({ onOpenMore, counts }: BottomBarProps) => {
  const { t } = useTranslation()
  const navCounts = counts ?? EMPTY_NAV_COUNTS

  return (
    <nav className="p-shell__bottom" aria-label={t("nav.primary")}>
      <ul className="p-bottom-nav">
        {MOBILE_SECTIONS.map((section) => {
          const count = countForSection(section.to, navCounts)
          return (
            <li key={section.to}>
              <Link
                to={section.to}
                className="p-bottom-nav__link"
                activeProps={{ "aria-current": "page" }}
              >
                <section.Icon />
                <span>{t(section.labelKey)}</span>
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
