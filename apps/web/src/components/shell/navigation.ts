import type { IntentIcon } from "../../ui/icons"
import {
  IntentIcon as IntentSectionIcon,
  MemoryIcon,
  ProjectIcon,
  RunnerIcon,
  SettingsIcon,
  TodayIcon,
} from "../../ui/icons"

type IconComponent = typeof IntentIcon

export type NavSection = {
  to: "/today" | "/intents" | "/projects" | "/runners" | "/memory" | "/settings"
  labelKey: string
  Icon: IconComponent
}

export const NAV_SECTIONS: readonly NavSection[] = [
  { to: "/today", labelKey: "nav.today", Icon: TodayIcon },
  { to: "/intents", labelKey: "nav.intents", Icon: IntentSectionIcon },
  { to: "/projects", labelKey: "nav.projects", Icon: ProjectIcon },
  { to: "/runners", labelKey: "nav.runners", Icon: RunnerIcon },
  { to: "/memory", labelKey: "nav.memory", Icon: MemoryIcon },
  { to: "/settings", labelKey: "nav.settings", Icon: SettingsIcon },
]

export const MOBILE_SECTIONS: readonly NavSection[] = NAV_SECTIONS.filter(
  (section) => section.to !== "/projects" && section.to !== "/settings",
)
