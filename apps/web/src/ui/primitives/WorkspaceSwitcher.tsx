import { useId, useMemo, useRef, useState } from "react"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import type { KeyboardEvent } from "react"
import { ChevronDownIcon } from "../icons/icons"
import { Avatar, initialsOf } from "./Avatar"
import { Popover } from "./Popover"

export type WorkspaceSwitcherOption = {
  key: string
  name: string
  roleLabel: string
  projectsLabel: string
}

export type WorkspaceTriggerLabelInput = {
  triggerName: string
  name: string
  key: string
  triggerRole: string
  projectsLabel: string
}

export const workspaceTriggerLabel = (
  { triggerName, name, key, triggerRole, projectsLabel }: WorkspaceTriggerLabelInput,
  order: "full" | "compact" = "full",
): string => {
  const visible = `${triggerName}: ${initialsOf(name)}. ${name}`
  return order === "compact"
    ? `${visible}, ${projectsLabel}, ${key}, ${triggerRole}`
    : `${visible}, ${key}, ${triggerRole}, ${projectsLabel}`
}

export type WorkspaceSwitcherProps = {
  workspaces: readonly WorkspaceSwitcherOption[]
  activeKey: string
  onSelect: (key: string) => void
  triggerName: string
  triggerRole: string
  /** Native tooltip for compact placements; visual text stays unchanged. */
  triggerTitle?: string
  searchPlaceholder: string
  emptyText: string
  closeLabel: string
}

export const WorkspaceSwitcher = ({
  workspaces,
  activeKey,
  onSelect,
  triggerName,
  triggerRole,
  triggerTitle,
  searchPlaceholder,
  emptyText,
  closeLabel,
}: WorkspaceSwitcherProps) => {
  const generatedId = useId()
  const listId = `${generatedId}-list`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const active = workspaces.find((workspace) => workspace.key === activeKey)
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    if (needle === "") return workspaces
    return workspaces.filter(
      (workspace) =>
        workspace.name.toLocaleLowerCase().includes(needle) ||
        workspace.key.toLocaleLowerCase().includes(needle),
    )
  }, [query, workspaces])
  const current = matches[activeIndex]
  const phone = useMediaQuery("(max-width: 767px)")
  if (active === undefined) return null
  const triggerLabel = workspaceTriggerLabel(
    {
      triggerName,
      name: active.name,
      key: active.key,
      triggerRole,
      projectsLabel: active.projectsLabel,
    },
    phone ? "compact" : "full",
  )

  const close = () => {
    setOpen(false)
    setQuery("")
    setActiveIndex(0)
    triggerRef.current?.focus()
  }

  const choose = (key: string) => {
    onSelect(key)
    close()
  }

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setActiveIndex((index) => Math.min(matches.length - 1, index + 1))
        break
      case "ArrowUp":
        event.preventDefault()
        setActiveIndex((index) => Math.max(0, index - 1))
        break
      case "Home":
        event.preventDefault()
        setActiveIndex(0)
        break
      case "End":
        event.preventDefault()
        setActiveIndex(matches.length - 1)
        break
      case "Enter": {
        event.preventDefault()
        if (current !== undefined) choose(current.key)
        break
      }
      default:
        break
    }
  }

  return (
    <div className="p-workspace-switcher">
      <Popover
        trigger={
          <button
            ref={triggerRef}
            type="button"
            className="p-workspace-switcher__trigger"
            aria-label={triggerLabel}
            title={triggerTitle}
          >
            <Avatar name={active.name} size="sm" decorative />{" "}
            <span className="p-workspace-switcher__text">
              <span className="p-workspace-switcher__name">{active.name}</span>{" "}
              <span className="p-workspace-switcher__meta">
                <span className="p-workspace-switcher__key">{active.key}</span>{" "}
                <span className="p-workspace-switcher__role">{active.roleLabel}</span>{" "}
                <span className="p-workspace-switcher__projects">{active.projectsLabel}</span>
              </span>
            </span>
            <ChevronDownIcon />
          </button>
        }
        label={triggerName}
        triggerLabel={null}
        closeLabel={closeLabel}
        className="p-workspace-switcher__panel"
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            setQuery("")
            setActiveIndex(0)
          }
        }}
      >
        <div className="p-workspace-switcher__body">
          <input
            type="search"
            role="combobox"
            className="p-workspace-switcher__search"
            aria-label={searchPlaceholder}
            aria-autocomplete="list"
            aria-expanded={true}
            aria-controls={listId}
            aria-activedescendant={
              current === undefined ? undefined : `${listId}-${String(activeIndex)}`
            }
            placeholder={searchPlaceholder}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleSearchKeyDown}
          />
          {matches.length === 0 ? (
            <p className="p-workspace-switcher__empty">{emptyText}</p>
          ) : (
            <div
              id={listId}
              role="listbox"
              aria-label={triggerName}
              className="p-workspace-switcher__list"
            >
              {matches.map((workspace, index) => (
                <button
                  key={workspace.key}
                  id={`${listId}-${String(index)}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  className="p-workspace-switcher__option"
                  aria-selected={workspace.key === activeKey}
                  data-active={index === activeIndex ? "true" : undefined}
                  onClick={() => {
                    choose(workspace.key)
                  }}
                >
                  <Avatar name={workspace.name} size="sm" decorative />
                  <span className="p-workspace-switcher__option-text">
                    <span className="p-workspace-switcher__option-name">{workspace.name}</span>
                    <span className="p-workspace-switcher__option-meta">
                      <span className="p-workspace-switcher__option-key">{workspace.key}</span>
                      <span className="p-workspace-switcher__option-role">
                        {workspace.roleLabel}
                      </span>
                      <span className="p-workspace-switcher__option-projects">
                        {workspace.projectsLabel}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Popover>
    </div>
  )
}
