import { Link, useLocation } from "@tanstack/react-router"
import { useRef } from "react"
import type { KeyboardEvent, ReactNode } from "react"
import { useTranslation } from "react-i18next"

const TABS = [
  { key: "overview", to: "/intents/$id", labelKey: "intent.tabs.overview" },
  { key: "context", to: "/intents/$id/context", labelKey: "intent.tabs.context" },
  { key: "execution", to: "/intents/$id/execution", labelKey: "intent.tabs.execution" },
  { key: "acceptance", to: "/intents/$id/acceptance", labelKey: "intent.tabs.acceptance" },
] as const

export type IntentTabsProps = {
  intentId: string
  children: ReactNode
}

export const IntentTabs = ({ intentId, children }: IntentTabsProps) => {
  const { t } = useTranslation()
  const pathname = useLocation({ select: (location) => location.pathname })
  const refs = useRef<(HTMLAnchorElement | null)[]>([])
  const basePath = `/intents/${intentId}`
  const selectedIndex = TABS.findIndex((tab) =>
    tab.key === "overview" ? pathname === basePath : pathname === `${basePath}/${tab.key}`,
  )
  const selected = selectedIndex === -1 ? undefined : TABS[selectedIndex]
  const reserved = selected === undefined
  const activeIndex = reserved ? 0 : selectedIndex

  const focusTab = (index: number) => {
    refs.current[index]?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const focused = refs.current.findIndex((element) => element === document.activeElement)
    const from = focused === -1 ? activeIndex : focused
    const last = TABS.length - 1
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault()
        focusTab(from >= last ? 0 : from + 1)
        break
      case "ArrowLeft":
        event.preventDefault()
        focusTab(from <= 0 ? last : from - 1)
        break
      case "Home":
        event.preventDefault()
        focusTab(0)
        break
      case "End":
        event.preventDefault()
        focusTab(last)
        break
      case " ":
        event.preventDefault()
        refs.current[from]?.click()
        break
      default:
        break
    }
  }

  return (
    <>
      <div
        className="p-intent-tabs"
        role="tablist"
        aria-label={t("intent.tabsLabel")}
        onKeyDown={handleKeyDown}
      >
        {TABS.map((tab, index) => (
          <Link
            key={tab.key}
            ref={(element) => {
              refs.current[index] = element
            }}
            id={`intent-tab-${tab.key}`}
            role="tab"
            aria-selected={tab.key === selected?.key}
            aria-controls={`intent-panel-${tab.key}`}
            tabIndex={index === activeIndex ? 0 : -1}
            className="p-intent-tab"
            to={tab.to}
            params={{ id: intentId }}
          >
            {t(tab.labelKey)}
          </Link>
        ))}
      </div>
      <div
        role={reserved ? undefined : "tabpanel"}
        id={reserved ? "intent-panel-reserved" : `intent-panel-${selected.key}`}
        aria-labelledby={reserved ? undefined : `intent-tab-${selected.key}`}
        className="p-intent-panel"
      >
        {children}
      </div>
    </>
  )
}
