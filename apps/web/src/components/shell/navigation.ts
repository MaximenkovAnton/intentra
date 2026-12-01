import type { IntentIcon } from "../../ui/icons"
import {
  IntentIcon as IntentSectionIcon,
  MemoryIcon,
  ProjectIcon,
  RunnerIcon,
  SettingsIcon,
  SparkIcon,
  TodayIcon,
} from "../../ui/icons"

type IconComponent = typeof IntentIcon

export type NavSection = {
  to: "/overview" | "/intents" | "/projects" | "/runners" | "/memory" | "/settings" | "/agents"
  labelKey: string
  Icon: IconComponent
  adminOnly?: true
}

export const NAV_SECTIONS: readonly NavSection[] = [
  { to: "/overview", labelKey: "nav.overview", Icon: TodayIcon },
  { to: "/intents", labelKey: "nav.intents", Icon: IntentSectionIcon },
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

export const MOBILE_SECTIONS: readonly NavSection[] = NAV_SECTIONS.filter(
  (section) => section.adminOnly !== true && section.to !== "/projects" && section.to !== "/settings",
)
