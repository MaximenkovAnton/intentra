import { useLocation, useNavigate } from "@tanstack/react-router"
import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { useSearch as useSearchQuery, useSetActiveWorkspace } from "../../api/readModels"
import type { SearchHit } from "../../api/types"
import { XIcon } from "../../ui/icons"
import { useTheme } from "../../theme/ThemeProvider"
import { Dialog } from "../../ui/primitives/Dialog"
import { NAV_SECTIONS, visibleSections } from "./navigation"
import { useRouteWorkspace } from "./useRouteWorkspace"

type PaletteTarget =
  | "/work"
  | "/projects"
  | "/runners"
  | "/memory"
  | "/settings"
  | "/agents"

const HREFS: Record<PaletteTarget, string> = {
  "/work": "/work",
  "/projects": "/projects",
  "/runners": "/runners",
  "/memory": "/memory",
  "/settings": "/settings",
  "/agents": "/agents",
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

type HitCommand = {
  id: string
  group: "projects" | "intents" | "runners" | "memory"
  label: string
  hit: SearchHit
}

type Command = NavigationCommand | ActionCommand | HitCommand

const GROUP_LABEL_KEYS = {
  actions: "palette.actions",
  navigation: "palette.navigation",
  projects: "palette.groups.projects",
  intents: "palette.groups.intents",
  runners: "palette.groups.runners",
  memory: "palette.groups.memory",
} as const

type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  isAdmin: boolean
}

export const CommandPalette = ({ open, onOpenChange, isAdmin }: CommandPaletteProps) => {
  const { t, i18n } = useTranslation()
  const { setMode } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const route = useRouteWorkspace()
  const setActiveWorkspace = useSetActiveWorkspace()
  const activeWorkspace = route.workspace
  const [query, setQuery] = useState("")
  const [debounced, setDebounced] = useState("")
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const trimmed = query.trim()

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(trimmed)
    }, 150)
    return () => {
      clearTimeout(timer)
    }
  }, [trimmed])

  const search = useSearchQuery(debounced, activeWorkspace?.key ?? null)

  const switchWorkspace = (workspaceKey: string) => {
    setActiveWorkspace.mutate(
      { workspaceKey },
      {
        onSuccess: () => {
          if (location.pathname !== "/work") return
          void navigate({
            to: "/work",
            search: (previous) => ({ ...previous, workspace: workspaceKey }),
            replace: true,
          })
        },
      },
    )
  }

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
    ...route.workspaces
      .filter((workspace) => workspace.key !== activeWorkspace?.key)
      .map((workspace) => ({
        id: `workspace-${workspace.key}`,
        group: "actions" as const,
        label: workspace.name,
        run: () => {
          switchWorkspace(workspace.key)
        },
      })),
    ...visibleSections(NAV_SECTIONS, isAdmin).map((section) => ({
      id: `nav-${section.to.slice(1)}`,
      group: "navigation" as const,
      label: t(section.labelKey),
      to: section.to,
    })),
  ]

  const hits: HitCommand[] =
    search.data === undefined
      ? []
      : [
          ...search.data.projects.map((hit) => ({
            id: `project-${hit.id}`,
            group: "projects" as const,
            label: hit.title,
            hit,
          })),
          ...search.data.intents.map((hit) => ({
            id: `intent-${hit.id}`,
            group: "intents" as const,
            label: hit.title,
            hit,
          })),
          ...search.data.runners.map((hit) => ({
            id: `runner-${hit.id}`,
            group: "runners" as const,
            label: hit.title,
            hit,
          })),
          ...search.data.memory.map((hit) => ({
            id: `memory-${hit.id}`,
            group: "memory" as const,
            label: hit.title,
            hit,
          })),
        ]

  const groups = (
    ["actions", "navigation", "projects", "intents", "runners", "memory"] as const
  )
    .map((group) => ({
      group,
      items:
        group === "actions" || group === "navigation"
          ? commands.filter((command) => command.group === group)
          : hits.filter((hit) => hit.group === group),
    }))
    .filter((entry) => entry.items.length > 0)
  const flat: Command[] = groups.flatMap((entry) => entry.items)
  const active = flat[Math.min(highlight, Math.max(0, flat.length - 1))]
  const activeId = active === undefined ? undefined : `${listId}-${active.id}`
  const searching = debounced.length >= 2 && search.isFetching

  useEffect(() => {
    if (!open) return
    setQuery("")
    setDebounced("")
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
    if (command.group === "actions") {
      command.run()
      return
    }
    const { hit } = command
    if (hit.kind === "project" && hit.projectKey !== null) {
      void navigate({ to: "/intents", search: { project: hit.projectKey } })
      return
    }
    if (hit.kind === "intent") {
      void navigate({ to: "/intents/$id", params: { id: hit.id } })
      return
    }
    if (hit.kind === "memory" && hit.projectKey !== null) {
      void navigate({ to: "/memory", search: { project: hit.projectKey } })
      return
    }
    void navigate({ to: "/runners" })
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
      variant="palette"
      initialFocusRef={inputRef}
    >
      <div className="p-palette">
        <div className="p-palette__top">
          {activeWorkspace === null ? (
            <span />
          ) : (
            <p className="p-palette__context">
              {t("palette.workspace", { name: activeWorkspace.name })}
            </p>
          )}
          <button
            type="button"
            className="p-palette__close"
            aria-label={t("common.close")}
            onClick={() => onOpenChange(false)}
          >
            <XIcon />
          </button>
        </div>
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
        {searching ? <p className="p-palette__empty">{t("palette.searching")}</p> : null}
        {debounced.length >= 2 && search.isError ? (
          <p className="p-palette__empty" role="status">
            {t("palette.searchUnavailable")}
          </p>
        ) : null}
        {flat.length === 0 ? (
          <p className="p-palette__empty">{t("palette.noResults")}</p>
        ) : (
          <div id={listId} role="listbox" aria-label={t("palette.title")}>
            {groups.map(({ group, items }) => {
              const groupLabel = t(GROUP_LABEL_KEYS[group])
              return (
                <div key={group} role="group" aria-label={groupLabel}>
                  <p className="p-palette__group">{groupLabel}</p>
                  {items.map((item) => {
                    const index = flat.indexOf(item)
                    return (
                      <button
                        key={item.id}
                        id={`${listId}-${item.id}`}
                        type="button"
                        role="option"
                        aria-selected={index === Math.min(highlight, Math.max(0, flat.length - 1))}
                        className="p-palette__option"
                        onMouseEnter={() => setHighlight(index)}
                        onClick={() => select(item)}
                      >
                        {item.label}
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
