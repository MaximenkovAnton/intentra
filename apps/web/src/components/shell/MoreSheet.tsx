import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useActiveNotifications } from "../../api/readModels"
import { PwaInstallRow } from "../pwa/PwaInstallRow"
import { Button, CountBadge, Sheet } from "../../ui/primitives"
import { LanguageChoice, ThemeChoice } from "./PreferenceControls"
import { useRouteWorkspace } from "./useRouteWorkspace"

type MoreSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenSearch: () => void
  onLogout: () => void
  isAdmin: boolean
}

export const MoreSheet = ({ open, onOpenChange, onOpenSearch, onLogout, isAdmin }: MoreSheetProps) => {
  const { t } = useTranslation()
  const route = useRouteWorkspace()
  const active = useActiveNotifications(route.workspace?.key ?? null)
  const unseen = active.data?.total ?? 0

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("more.title")}
      closeLabel={t("common.close")}
    >
      <nav className="p-more" aria-label={t("more.title")}>
        <Link className="p-more__link" to="/work" onClick={() => onOpenChange(false)}>
          {t("nav.work")}
        </Link>
        <Link className="p-more__link" to="/projects" onClick={() => onOpenChange(false)}>
          {t("nav.projects")}
        </Link>
        <Link className="p-more__link" to="/notifications" onClick={() => onOpenChange(false)}>
          {t("notifications.title")}
          {unseen > 0 ? (
            <>
              {" "}
              <CountBadge count={unseen} />
            </>
          ) : null}
        </Link>
        <Link className="p-more__link" to="/workspace" onClick={() => onOpenChange(false)}>
          {t("nav.workspace")}
        </Link>
        <Link className="p-more__link" to="/settings" onClick={() => onOpenChange(false)}>
          {t("more.settings")}
        </Link>
        {isAdmin ? (
          <Link className="p-more__link" to="/agents" onClick={() => onOpenChange(false)}>
            {t("more.agents")}
          </Link>
        ) : null}
        <button type="button" className="p-more__link" onClick={onOpenSearch}>
          {t("more.search")}
        </button>
      </nav>
      <div className="p-more__section">
        <h3>{t("more.language")}</h3>
        <LanguageChoice />
      </div>
      <div className="p-more__section">
        <h3>{t("more.theme")}</h3>
        <ThemeChoice />
      </div>
      <div className="p-more__section">
        <h3>{t("pwa.sectionTitle")}</h3>
        <PwaInstallRow />
      </div>
      <Button variant="ghost" size="sm" onClick={onLogout}>
        {t("more.logout")}
      </Button>
    </Sheet>
  )
}
