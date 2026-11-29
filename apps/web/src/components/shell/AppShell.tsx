import { Outlet, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import type { MouseEvent, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { NotificationArrival } from "../../api/events"
import { useShellEvents } from "../../api/events"
import { useLogout } from "../../api/queries"
import { useMeContext } from "../../api/readModels"
import type { ProjectAccess } from "../../auth/permissions"
import { revokeChannelPush } from "../../channels/push"
import { PwaUpdateToast } from "../pwa/PwaUpdateToast"
import { readCache } from "../../pwa/readCache"
import { clearRuntimeCaches } from "../../pwa/runtime"
import { sessionBus } from "../../pwa/session"
import { BottomBar } from "./BottomBar"
import { CommandPalette } from "./CommandPalette"
import { LiveRegions } from "./LiveRegions"
import { MoreSheet } from "./MoreSheet"
import { NotificationBell } from "./NotificationBell"
import { NotificationToasts } from "./NotificationToasts"
import type { NotificationArrivalEntry } from "./NotificationToasts"
import { Rail } from "./Rail"
import { ShellStreamProvider } from "./ShellStreamContext"
import { Sidebar } from "./Sidebar"
import { TopBar } from "./TopBar"
import { useActiveProjectKey } from "./activeProject"
import { useIsCompact } from "./useIsCompact"

type ShellPwaDeps = {
  revokePush: () => Promise<void>
  clearReadCache: () => Promise<void>
  clearRuntime: () => Promise<void>
  announceSignOut: () => void
}

const defaultPwaDeps: ShellPwaDeps = {
  revokePush: revokeChannelPush,
  clearReadCache: () => readCache.clear(),
  clearRuntime: clearRuntimeCaches,
  announceSignOut: () => sessionBus.announceSignOut(),
}

type AppShellProps = {
  children?: ReactNode
  pwa?: Partial<ShellPwaDeps>
}

export const AppShell = ({ children, pwa }: AppShellProps) => {
  const deps: ShellPwaDeps = { ...defaultPwaDeps, ...pwa }
  const { t } = useTranslation()
  const navigate = useNavigate()
  const activeKey = useActiveProjectKey()
  const context = useMeContext()
  const logout = useLogout()
  const compact = useIsCompact()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [arrivals, setArrivals] = useState<NotificationArrivalEntry[]>([])
  const paletteTriggerRef = useRef<HTMLButtonElement>(null)
  const arrivalKey = useRef(0)

  const handleNotification = (notification: NotificationArrival) => {
    arrivalKey.current += 1
    const entry: NotificationArrivalEntry = { key: arrivalKey.current, arrival: notification }
    setArrivals((current) => [...current, entry].slice(-20))
  }

  const streamStatus = useShellEvents(handleNotification)

  const isAdmin = context.data?.user.isAdmin === true
  const projects = context.data?.projects ?? []
  const currentKey = activeKey ?? context.data?.activeProject?.key
  const current = projects.find((project) => project.key === currentKey)
  const role: ProjectAccess | null = current?.role ?? null
  const summaries = projects.map((project) => ({
    key: project.key,
    name: project.name,
    role: project.role,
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
    void (async () => {
      const bestEffort = async (action: () => Promise<void>): Promise<void> => {
        try {
          await action()
        } catch {
          return
        }
      }
      await deps.revokePush()
      await bestEffort(deps.clearReadCache)
      await bestEffort(deps.clearRuntime)
      deps.announceSignOut()
      try {
        const result = await logout.mutateAsync()
        if (result?.redirectUrl) {
          window.location.assign(result.redirectUrl)
          return
        }
        void navigate({ to: "/login", replace: true })
      } catch {
        return
      }
    })()
  }

  const openPalette = () => {
    paletteTriggerRef.current?.focus()
    setPaletteOpen(true)
  }

  return (
    <ShellStreamProvider status={streamStatus}>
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
          bell={compact ? undefined : <NotificationBell />}
        />
        <Sidebar onNewIntent={() => void navigate({ to: "/intents" })} isAdmin={isAdmin} />
        <Rail isAdmin={isAdmin} />
        <main id="main-content" tabIndex={-1} className="p-shell__main">
          {children ?? <Outlet />}
        </main>
        <BottomBar onOpenMore={() => setMoreOpen(true)} />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} isAdmin={isAdmin} />
        <NotificationToasts arrivals={arrivals} />
        <PwaUpdateToast />
        <MoreSheet
          open={moreOpen}
          onOpenChange={setMoreOpen}
          onOpenSearch={() => {
            setMoreOpen(false)
            setPaletteOpen(true)
          }}
          onLogout={handleLogout}
          isAdmin={isAdmin}
        />
      </div>
    </ShellStreamProvider>
  )
}
