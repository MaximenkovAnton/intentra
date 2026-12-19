import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Avatar, Button, initialsOf, Popover } from "../../ui/primitives"
import { LanguageChoice, ThemeChoice } from "./PreferenceControls"

export type UserSummary = {
  name: string
  email: string
  avatarUrl: string | null
}

type UserMenuProps = {
  user: UserSummary
  isAdmin: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onLogout: () => void
}

export const UserMenu = ({
  user,
  isAdmin,
  open,
  onOpenChange,
  onLogout,
}: UserMenuProps) => {
  const { t } = useTranslation()
  // The initials are the visible label of the avatar trigger, so WCAG 2.5.3 requires
  // them in the accessible name (axe label-content-name-mismatch).
  const menuLabel = `${initialsOf(user.name)} — ${t("userMenu.label")}`

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      label={menuLabel}
      closeLabel={t("common.close")}
      trigger={
        <button
          type="button"
          className="p-avatar-button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        >
          <Avatar name={user.name} size="sm" decorative />
        </button>
      }
    >
      <div className="p-usermenu">
        <div className="p-usermenu__identity">
          <Avatar name={user.name} size="md" />
          <div>
            <p className="p-usermenu__name">{user.name}</p>
            <p className="p-usermenu__email">{user.email}</p>
          </div>
        </div>
        <nav className="p-usermenu__nav" aria-label={t("userMenu.label")}>
          <Link className="p-usermenu__link" to="/workspace" onClick={() => onOpenChange(false)}>
            {t("nav.workspace")}
          </Link>
          <Link className="p-usermenu__link" to="/settings" onClick={() => onOpenChange(false)}>
            {t("userMenu.settings")}
          </Link>
          {isAdmin ? (
            <Link className="p-usermenu__link" to="/agents" onClick={() => onOpenChange(false)}>
              {t("nav.agentTeam")}
            </Link>
          ) : null}
        </nav>
        <div className="p-usermenu__section">
          <p className="p-usermenu__section-title">{t("userMenu.language")}</p>
          <LanguageChoice />
        </div>
        <div className="p-usermenu__section">
          <p className="p-usermenu__section-title">{t("userMenu.theme")}</p>
          <ThemeChoice />
        </div>
        <Button variant="ghost" size="sm" onClick={onLogout}>
          {t("userMenu.logout")}
        </Button>
      </div>
    </Popover>
  )
}
