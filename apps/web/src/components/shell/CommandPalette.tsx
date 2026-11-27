import { useNavigate } from "@tanstack/react-router"
import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { useTheme } from "../../theme/ThemeProvider"
import { Dialog } from "../../ui/primitives"

type PaletteTarget = "/today" | "/intents" | "/projects" | "/runners" | "/memory" | "/settings"

const HREFS: Record<PaletteTarget, string> = {
  "/today": "/today",
  "/intents": "/intents",
  "/projects": "/projects",
  "/runners": "/runners",
  "/memory": "/memory",
  "/settings": "/settings",
}

type NavigationCommand = {
  id: string
  group: "navigation"
  label: string
  to: PaletteTarget
}

type ActionCommand = {
  id: string
  group: "actions"
  label: string
  run: () => void
}

type Command = NavigationCommand | ActionCommand

type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const CommandPalette = ({ open, onOpenChange }: CommandPaletteProps) => {
  const { t, i18n } = useTranslation()
  const { setMode } = useTheme()
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const commands: Command[] = [
    {
      id: "theme-dark",
      group: "actions",
      label: t("palette.themeDark"),
      run: () => setMode("dark"),
    },
    {
      id: "theme-light",
      group: "actions",
      label: t("palette.themeLight"),
      run: () => setMode("light"),
    },
    {
      id: "language-en",
      group: "actions",
      label: t("palette.languageEn"),
      run: () => {
        void i18n.changeLanguage("en")
      },
    },
    {
      id: "language-ru",
      group: "actions",
      label: t("palette.languageRu"),
      run: () => {
        void i18n.changeLanguage("ru")
      },
    },
    { id: "nav-today", group: "navigation", label: t("nav.today"), to: "/today" },
    { id: "nav-intents", group: "navigation", label: t("nav.intents"), to: "/intents" },
    { id: "nav-projects", group: "navigation", label: t("nav.projects"), to: "/projects" },
    { id: "nav-runners", group: "navigation", label: t("nav.runners"), to: "/runners" },
    { id: "nav-memory", group: "navigation", label: t("nav.memory"), to: "/memory" },
    { id: "nav-settings", group: "navigation", label: t("nav.settings"), to: "/settings" },
  ]

  const needle = query.trim().toLowerCase()
  const filtered = commands.filter((command) => command.label.toLowerCase().includes(needle))
  const groups = (["actions", "navigation"] as const)
    .map((group) => ({ group, items: filtered.filter((command) => command.group === group) }))
    .filter((entry) => entry.items.length > 0)
  const flat = groups.flatMap((entry) => entry.items)
  const active = flat[highlight]
  const activeId = active === undefined ? undefined : `${listId}-${active.id}`

  useEffect(() => {
    if (!open) return
    setQuery("")
    setHighlight(0)
    const timer = setTimeout(() => inputRef.current?.focus(), 0)
    return () => {
      clearTimeout(timer)
    }
  }, [open])

  const select = (command: Command) => {
    onOpenChange(false)
    if (command.group === "navigation") {
      void navigate({ to: command.to })
      return
    }
    command.run()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      if (flat.length > 0) setHighlight((current) => (current + 1) % flat.length)
      return
    }
    if (event.key === "ArrowUp") {
      event.preventDefault()
      if (flat.length > 0) setHighlight((current) => (current - 1 + flat.length) % flat.length)
      return
    }
    if (event.key !== "Enter" || active === undefined) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) {
      if (active.group !== "navigation") return
      window.open(HREFS[active.to], "_blank", "noopener,noreferrer")
      onOpenChange(false)
      return
    }
    select(active)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("palette.title")}
      closeLabel={t("common.close")}
    >
      <div className="p-palette">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          className="p-palette__input"
          aria-label={t("palette.inputLabel")}
          aria-expanded={flat.length > 0}
          aria-controls={listId}
          aria-activedescendant={activeId}
          placeholder={t("palette.placeholder")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setHighlight(0)
          }}
          onKeyDown={handleKeyDown}
        />
        {flat.length === 0 ? (
          <p className="p-palette__empty">{t("palette.noResults")}</p>
        ) : (
          <div id={listId} role="listbox" aria-label={t("palette.title")}>
            {groups.map(({ group, items }) => {
              const groupLabel = t(group === "actions" ? "palette.actions" : "palette.navigation")
              return (
                <div key={group} role="group" aria-label={groupLabel}>
                  <p className="p-palette__group">{groupLabel}</p>
                  {items.map((command) => {
                    const index = flat.indexOf(command)
                    return (
                      <button
                        key={command.id}
                        id={`${listId}-${command.id}`}
                        type="button"
                        role="option"
                        aria-selected={index === highlight}
                        className="p-palette__option"
                        onMouseEnter={() => setHighlight(index)}
                        onClick={() => select(command)}
                      >
                        {command.label}
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
