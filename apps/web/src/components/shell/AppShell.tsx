import { Outlet, useLocation, useNavigate, useRouter } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import type { MouseEvent, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useShellEvents } from "../../api/events"
import { useLogout } from "../../api/queries"
import { useMeContext } from "../../api/readModels"
import { revokeChannelPush } from "../../channels/push"
import { useVisualViewport } from "../../hooks/useVisualViewport"
import { PwaUpdateToast } from "../pwa/PwaUpdateToast"
import { readCache } from "../../pwa/readCache"
import { clearRuntimeCaches } from "../../pwa/runtime"
import { sessionBus } from "../../pwa/session"
import { BottomBar } from "./BottomBar"
import { CommandPalette } from "./CommandPalette"
import { LiveRegions } from "./LiveRegions"
import { MoreSheet } from "./MoreSheet"
import { OverlayHistoryRoot } from "./OverlayHistoryRoot"
import { Rail } from "./Rail"
import { ShellStreamProvider } from "./ShellStreamContext"
import { ShortcutsDialog } from "./ShortcutsDialog"
import { useShortcutsEnabled } from "./shortcutsStore"
import { applyDensity, useDensity } from "../../store/density"
import { Sidebar } from "./Sidebar"
import { TopBar } from "./TopBar"
import { detailBackTarget, isDetailRoute } from "./navigation"
import { useNavCounts } from "./useNavCounts"
import { useDensityAccountSync } from "./useDensityAccount"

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
  const location = useLocation()
  const router = useRouter()
  const context = useMeContext()
  const logout = useLogout()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const paletteTriggerRef = useRef<HTMLButtonElement>(null)
  const currentHrefRef = useRef(location.href)
  const previousHrefRef = useRef<string | null>(null)
  const shortcutsOn = useShortcutsEnabled()
  const density = useDensity()
  useDensityAccountSync(context.data?.user.density)
  const detail = isDetailRoute(location.pathname)
  const routeKey = location.pathname
  const navCounts = useNavCounts()

  useEffect(() => {
    applyDensity(density)
  }, [density])

  useEffect(() => {
    if (currentHrefRef.current === location.href) return
    previousHrefRef.current = currentHrefRef.current
    currentHrefRef.current = location.href
  }, [location.href])

  useVisualViewport()
  const streamStatus = useShellEvents()

  const isAdmin = context.data?.user.isAdmin === true

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (moreOpen || userMenuOpen || helpOpen) return
      const target = event.target
      const editable =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      const inLayer =
        target instanceof HTMLElement &&
        target.closest('[role="menu"], [role="listbox"], [role="combobox"], [role="dialog"]') !==
          null
      const alias = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k"
      if (alias) {
        event.preventDefault()
        paletteTriggerRef.current?.focus()
        setPaletteOpen(true)
        return
      }
      if (!shortcutsOn) return
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey
      const question = event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey
      if (!slash && !question) return
      if (editable || inLayer) return
      event.preventDefault()
      if (slash) {
        const surfaceSearch = Array.from(
          document.querySelectorAll<HTMLInputElement>("[data-surface-search]"),
        ).find(
          (element) =>
            !element.disabled && element.closest("[hidden], [aria-hidden='true']") === null,
        )
        if (surfaceSearch !== undefined) {
          surfaceSearch.focus()
          return
        }
        paletteTriggerRef.current?.focus()
        setPaletteOpen(true)
        return
      }
      setHelpOpen(true)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [helpOpen, moreOpen, shortcutsOn, userMenuOpen])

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

  const handleBack = () => {
    if (previousHrefRef.current !== null && previousHrefRef.current !== location.href) {
      router.history.back()
      return
    }
    const parent = detailBackTarget(location.pathname)
    if (parent !== null) void navigate({ href: parent })
  }

  return (
    <ShellStreamProvider status={streamStatus}>
      <OverlayHistoryRoot />
      <div className={detail ? "p-shell p-shell--detail" : "p-shell"}>
        <a className="p-skip-link p-shell__skip" href="#main-content" onClick={handleSkip}>
          {t("common.skipToContent")}
        </a>
        <LiveRegions />
        <TopBar
          user={context.data?.user}
          isAdmin={isAdmin}
          paletteOpen={paletteOpen}
          paletteTriggerRef={paletteTriggerRef}
          onOpenPalette={openPalette}
          userMenuOpen={userMenuOpen}
          onUserMenuOpenChange={setUserMenuOpen}
          onLogout={handleLogout}
          showBack={detail}
          onBack={handleBack}
        />
        <Sidebar
          onNewIntent={() => void navigate({ to: "/work", hash: "create" })}
          isAdmin={isAdmin}
          counts={navCounts}
        />
        <Rail
          onNewIntent={() => void navigate({ to: "/work", hash: "create" })}
          isAdmin={isAdmin}
          accountName={context.data?.user.name}
          counts={navCounts}
        />
        <main id="main-content" tabIndex={-1} className="p-shell__main">
          <div className="p-route" key={routeKey}>
            {children ?? <Outlet />}
          </div>
        </main>
        <BottomBar onOpenMore={() => setMoreOpen(true)} counts={navCounts} />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} isAdmin={isAdmin} />
        <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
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
