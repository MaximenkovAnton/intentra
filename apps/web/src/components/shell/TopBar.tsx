import type { ReactNode, RefObject } from "react"
import type { ProjectAccess } from "../../auth/permissions"
import { useTranslation } from "react-i18next"
import { SearchIcon } from "../../ui/icons"
import { ProjectSwitcher } from "./ProjectSwitcher"
import type { ProjectSummary } from "./ProjectSwitcher"
import { UserMenu } from "./UserMenu"
import type { UserSummary } from "./UserMenu"

type TopBarProps = {
  projects: ProjectSummary[]
  currentKey?: string
  currentName?: string
  role: ProjectAccess | null
  user: UserSummary | undefined
  paletteOpen: boolean
  paletteTriggerRef: RefObject<HTMLButtonElement | null>
  onOpenPalette: () => void
  userMenuOpen: boolean
  onUserMenuOpenChange: (open: boolean) => void
  onLogout: () => void
  bell?: ReactNode
}

export const TopBar = ({
  projects,
  currentKey,
  currentName,
  role,
  user,
  paletteOpen,
  paletteTriggerRef,
  onOpenPalette,
  userMenuOpen,
  onUserMenuOpenChange,
  onLogout,
  bell,
}: TopBarProps) => {
  const { t } = useTranslation()

  return (
    <header className="p-topbar">
      <div className="p-topbar__project">
        <ProjectSwitcher
          projects={projects}
          currentKey={currentKey}
          currentName={currentName}
          role={role}
        />
      </div>
      <div className="p-topbar__tools">
        {bell}
        <button
          ref={paletteTriggerRef}
          type="button"
          className="p-palette-trigger"
          aria-haspopup="dialog"
          aria-expanded={paletteOpen}
          onClick={onOpenPalette}
        >
          <SearchIcon />
          <span>{t("palette.trigger")}</span>
        </button>
        {user === undefined ? null : (
          <UserMenu
            user={user}
            open={userMenuOpen}
            onOpenChange={onUserMenuOpenChange}
            onLogout={onLogout}
          />
        )}
      </div>
    </header>
  )
}
