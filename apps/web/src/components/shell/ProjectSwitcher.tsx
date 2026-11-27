import { Link } from "@tanstack/react-router"
import { useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

export type ProjectSummary = { key: string; name: string }
export type ProjectRole = "owner" | "editor" | "viewer" | "admin" | null

type ProjectSwitcherProps = {
  projects: ProjectSummary[]
  currentKey?: string
  currentName?: string
  role: ProjectRole
  className?: string
}

export const ProjectSwitcher = ({
  projects,
  currentKey,
  currentName,
  role,
  className,
}: ProjectSwitcherProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const roleLabel = role === null ? null : t(`projects.members.roles.${role}`)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className={["p-project-switcher", className].filter(Boolean).join(" ")}>
      <button
        ref={triggerRef}
        type="button"
        className="p-project-switcher__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={listId}
        data-role={role ?? undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="p-project-switcher__name">
          {currentName ?? currentKey ?? t("nav.projects")}
        </span>
        {currentKey === undefined ? null : (
          <span className="p-project-switcher__meta">{currentKey}</span>
        )}
        {roleLabel === null ? null : (
          <span className="p-project-switcher__meta">{roleLabel}</span>
        )}
      </button>
      {open ? (
        <ul id={listId} className="p-project-switcher__list">
          {projects.map((project) => (
            <li key={project.key} className="p-project-switcher__item">
              <Link
                className="p-project-switcher__item-name"
                to="/projects/$key"
                params={{ key: project.key }}
                onClick={() => setOpen(false)}
              >
                {project.name}
              </Link>
              <span className="p-project-switcher__meta">{project.key}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
