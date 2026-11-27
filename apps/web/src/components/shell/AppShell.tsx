import { useNavigate } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { MouseEvent, ReactNode } from "react"
import { useLogout, useMyProjectRole, useProjects } from "../../api/queries"
import { BottomBar } from "./BottomBar"
import { LiveRegions } from "./LiveRegions"
import { Rail } from "./Rail"
import { Sidebar } from "./Sidebar"
import { TopBar } from "./TopBar"

type AppShellProps = {
  children?: ReactNode
  projectKey?: string
}

export const AppShell = ({ children, projectKey }: AppShellProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const projects = useProjects()
  const role = useMyProjectRole(projectKey)
  const logout = useLogout()

  const items = projects.data?.items ?? []
  const currentName = items.find((project) => project.key === projectKey)?.name

  const handleSkip = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    document.getElementById("main-content")?.focus()
  }

  const handleLogout = () => {
    void logout
      .mutateAsync()
      .then((result) => {
        if (result?.redirectUrl) {
          window.location.assign(result.redirectUrl)
          return
        }
        void navigate({ to: "/login", replace: true })
      })
      .catch(() => undefined)
  }

  return (
    <div className="p-shell">
      <a className="p-skip-link p-shell__skip" href="#main-content" onClick={handleSkip}>
        {t("common.skipToContent")}
      </a>
      <LiveRegions />
      <TopBar
        projects={items}
        currentKey={projectKey}
        currentName={currentName}
        role={role}
        onLogout={handleLogout}
      />
      <Sidebar projects={items} currentKey={projectKey} currentName={currentName} role={role} />
      <Rail />
      <main id="main-content" tabIndex={-1} className="p-shell__main">
        {children}
      </main>
      <BottomBar />
    </div>
  )
}
