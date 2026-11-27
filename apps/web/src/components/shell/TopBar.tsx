import { useTranslation } from "react-i18next"
import { Button } from "../../ui/primitives/Button"
import { LanguageSwitcher } from "../LanguageSwitcher"
import { ThemeToggle } from "../ThemeToggle"
import { ProjectSwitcher } from "./ProjectSwitcher"
import type { ProjectRole, ProjectSummary } from "./ProjectSwitcher"

type TopBarProps = {
  projects: ProjectSummary[]
  currentKey?: string
  currentName?: string
  role: ProjectRole
  onLogout: () => void
}

export const TopBar = ({ projects, currentKey, currentName, role, onLogout }: TopBarProps) => {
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
        <LanguageSwitcher />
        <div className="p-topbar__theme" role="group" aria-label={t("theme.label")}>
          <ThemeToggle />
        </div>
        <Button variant="ghost" size="sm" className="p-topbar__logout" onClick={onLogout}>
          {t("auth.logout")}
        </Button>
      </div>
    </header>
  )
}
