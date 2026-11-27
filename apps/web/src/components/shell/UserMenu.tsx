import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Avatar, Button, Popover } from "../../ui/primitives"
import { LanguageChoice, ThemeChoice } from "./PreferenceControls"

export type UserSummary = {
  name: string
  email: string
  avatarUrl: string | null
}

type UserMenuProps = {
  user: UserSummary
  open: boolean
  onOpenChange: (open: boolean) => void
  onLogout: () => void
}

export const UserMenu = ({ user, open, onOpenChange, onLogout }: UserMenuProps) => {
  const { t } = useTranslation()

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      label={t("userMenu.label")}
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
        <Link className="p-usermenu__link" to="/settings" onClick={() => onOpenChange(false)}>
          {t("userMenu.settings")}
        </Link>
        <div className="p-usermenu__section">
          <h3>{t("userMenu.language")}</h3>
          <LanguageChoice />
        </div>
        <div className="p-usermenu__section">
          <h3>{t("userMenu.theme")}</h3>
          <ThemeChoice />
        </div>
        <Button variant="ghost" size="sm" onClick={onLogout}>
          {t("userMenu.logout")}
        </Button>
      </div>
    </Popover>
  )
}
