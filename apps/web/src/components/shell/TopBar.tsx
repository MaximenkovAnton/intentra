import { Link } from "@tanstack/react-router"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"
import { Logo } from "../../ui/brand"
import { ChevronLeftIcon, SearchIcon } from "../../ui/icons"
import { NotificationBell } from "./NotificationBell"
import { UserMenu } from "./UserMenu"
import type { UserSummary } from "./UserMenu"
import type { ProjectSummary } from "./ProjectSwitcher"
import { WorkspaceSwitcherHost } from "./WorkspaceSwitcherHost"

type TopBarProps = {
  projects: ProjectSummary[]
  currentKey?: string
  user: UserSummary | undefined
  isAdmin: boolean
  paletteOpen: boolean
  paletteTriggerRef: RefObject<HTMLButtonElement | null>
  onOpenPalette: () => void
  userMenuOpen: boolean
  onUserMenuOpenChange: (open: boolean) => void
  onLogout: () => void
  showBack?: boolean
  onBack?: () => void
}

export const TopBar = ({
  projects,
  currentKey,
  user,
  isAdmin,
  paletteOpen,
  paletteTriggerRef,
  onOpenPalette,
  userMenuOpen,
  onUserMenuOpenChange,
  onLogout,
  showBack = false,
  onBack,
}: TopBarProps) => {
  const { t } = useTranslation()

  return (
    <header className="p-topbar">
      <WorkspaceSwitcherHost />
      {showBack ? (
        <button
          type="button"
          className="p-topbar__back"
          aria-label={t("common.back")}
          onClick={onBack}
        >
          <ChevronLeftIcon />
        </button>
      ) : null}
      <Link className="p-topbar__mark" to="/work" aria-label={t("app.name")}>
        <Logo />
      </Link>
      <button
        ref={paletteTriggerRef}
        type="button"
        className="p-palette-trigger"
        aria-haspopup="dialog"
        aria-expanded={paletteOpen}
        aria-label={t("palette.trigger")}
        onClick={onOpenPalette}
      >
        <SearchIcon />
        <span className="p-palette-trigger__label">{t("palette.trigger")}</span>
        <span className="p-palette-trigger__shortcut" aria-hidden="true">
          /
        </span>
      </button>
      <div className="p-topbar__tools">
        <NotificationBell />
        {user === undefined ? null : (
          <UserMenu
            user={user}
            isAdmin={isAdmin}
            projects={projects}
            currentKey={currentKey}
            open={userMenuOpen}
            onOpenChange={onUserMenuOpenChange}
            onLogout={onLogout}
          />
        )}
      </div>
    </header>
  )
}
