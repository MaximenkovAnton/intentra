import type { IntentIcon } from "../../ui/icons"
import {
  MemoryIcon,
  ProjectIcon,
  RunnerIcon,
  SettingsIcon,
  SparkIcon,
  TodayIcon,
} from "../../ui/icons"

type IconComponent = typeof IntentIcon

type NavTarget = "/work" | "/projects" | "/runners" | "/memory" | "/settings" | "/agents"

export type NavSection = {
  to: NavTarget
  labelKey: string
  Icon: IconComponent
  adminOnly?: true
}

export const NAV_SECTIONS: readonly NavSection[] = [
  { to: "/work", labelKey: "nav.work", Icon: TodayIcon },
  { to: "/projects", labelKey: "nav.projects", Icon: ProjectIcon },
  { to: "/runners", labelKey: "nav.runners", Icon: RunnerIcon },
  { to: "/memory", labelKey: "nav.memory", Icon: MemoryIcon },
  { to: "/settings", labelKey: "nav.settings", Icon: SettingsIcon },
  { to: "/agents", labelKey: "nav.agentTeam", Icon: SparkIcon, adminOnly: true },
]

export const visibleSections = (
  sections: readonly NavSection[],
  isAdmin: boolean,
): readonly NavSection[] =>
  sections.filter((section) => section.adminOnly !== true || isAdmin)

export const MOBILE_SECTIONS: readonly NavSection[] = NAV_SECTIONS.slice(0, 4)

export const countForSection = (to: NavTarget, counts: { work: number; runners: number }): number =>
  to === "/work" ? counts.work : to === "/runners" ? counts.runners : 0

export const RAIL_SECTIONS: readonly NavSection[] = NAV_SECTIONS.filter(
  (section) => section.to !== "/settings",
)

/** Phone detail surfaces replace the bottom bar with a back arrow in the top bar. */
export const detailBackTarget = (pathname: string): string | null => {
  if (/^\/intents\/[^/]+/.test(pathname)) return "/work"
  if (/^\/projects\/[^/]+/.test(pathname)) return "/projects"
  if (pathname === "/workspace") return "/work"
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    return pathname === "/settings" ? "/work" : "/settings"
  }
  return null
}

export const isDetailRoute = (pathname: string): boolean => detailBackTarget(pathname) !== null
