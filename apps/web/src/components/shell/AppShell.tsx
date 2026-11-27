import { Outlet, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import type { MouseEvent, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useLogout } from "../../api/queries"
import { useMeContext } from "../../api/readModels"
import type { ProjectAccess } from "../../auth/permissions"
import { BottomBar } from "./BottomBar"
import { CommandPalette } from "./CommandPalette"
import { LiveRegions } from "./LiveRegions"
import { MoreSheet } from "./MoreSheet"
import { Rail } from "./Rail"
import { Sidebar } from "./Sidebar"
import { TopBar } from "./TopBar"
import { useActiveProjectKey } from "./activeProject"

type AppShellProps = {
  children?: ReactNode
}

export const AppShell = ({ children }: AppShellProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const activeKey = useActiveProjectKey()
  const context = useMeContext()
  const logout = useLogout()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const paletteTriggerRef = useRef<HTMLButtonElement>(null)

  const projects = context.data?.projects ?? []
  const currentKey = activeKey ?? context.data?.activeProject?.key
  const current = projects.find((project) => project.key === currentKey)
  const role: ProjectAccess | null = context.data?.user.isAdmin === true ? "admin" : current?.role ?? null
  const summaries = projects.map((project) => ({
    key: project.key,
    name: project.name,
    role: context.data?.user.isAdmin === true ? ("admin" as const) : project.role,
    counts: project.counts,
  }))

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return
      if (moreOpen || userMenuOpen) return
      event.preventDefault()
      paletteTriggerRef.current?.focus()
      setPaletteOpen(true)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [moreOpen, userMenuOpen])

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

  const openPalette = () => {
    paletteTriggerRef.current?.focus()
    setPaletteOpen(true)
  }

  return (
    <div className="p-shell">
      <a className="p-skip-link p-shell__skip" href="#main-content" onClick={handleSkip}>
        {t("common.skipToContent")}
      </a>
      <LiveRegions />
      <TopBar
        projects={summaries}
        currentKey={currentKey}
        currentName={current?.name}
        role={role}
        user={context.data?.user}
        paletteOpen={paletteOpen}
        paletteTriggerRef={paletteTriggerRef}
        onOpenPalette={openPalette}
        userMenuOpen={userMenuOpen}
        onUserMenuOpenChange={setUserMenuOpen}
        onLogout={handleLogout}
      />
      <Sidebar onNewIntent={() => void navigate({ to: "/intents" })} />
      <Rail />
      <main id="main-content" tabIndex={-1} className="p-shell__main">
        {children ?? <Outlet />}
      </main>
      <BottomBar onOpenMore={() => setMoreOpen(true)} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <MoreSheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        onOpenSearch={() => {
          setMoreOpen(false)
          setPaletteOpen(true)
        }}
        onLogout={handleLogout}
      />
    </div>
  )
}
