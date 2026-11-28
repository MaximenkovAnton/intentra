import { useNavigate, useRouterState } from "@tanstack/react-router"
import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { useUpdateMe } from "../../api/readModels"
import type { ProjectAccess } from "../../auth/permissions"
import { ToastStack } from "../../ui/primitives"

export type ProjectRole = ProjectAccess | null

export type ProjectSummary = {
  key: string
  name: string
  role: ProjectRole
  counts: { members: number; runners: number }
}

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
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const updateMe = useUpdateMe()
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const roleLabel = role === null ? null : t(`projects.members.roles.${role}`)
  const selectedIndex = Math.min(highlight, Math.max(0, projects.length - 1))

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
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

  const choose = (project: ProjectSummary) => {
    setOpen(false)
    triggerRef.current?.focus()
    updateMe.mutate(
      { activeProject: project.key },
      {
        onSuccess: () => {
          setToast(t("shell.projectToast", { name: project.name }))
        },
      },
    )
    if (pathname.startsWith("/projects")) {
      void navigate({ to: "/projects/$key", params: { key: project.key } })
    }
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (event.key === "ArrowDown") {
        event.preventDefault()
        setHighlight(0)
        setOpen(true)
      }
      return
    }
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setHighlight(Math.min(projects.length - 1, selectedIndex + 1))
      return
    }
    if (event.key === "ArrowUp") {
      event.preventDefault()
      setHighlight(Math.max(0, selectedIndex - 1))
      return
    }
    if (event.key !== "Enter") return
    event.preventDefault()
    const project = projects[selectedIndex]
    if (project !== undefined) choose(project)
  }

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
        onClick={() => {
          setHighlight(0)
          setOpen((value) => !value)
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="p-project-switcher__name">
          {currentName ?? currentKey ?? t("nav.projects")}
        </span>
        {roleLabel === null ? null : (
          <span className="p-project-switcher__meta">{roleLabel}</span>
        )}
        {currentKey === undefined ? null : (
          <span className="p-project-switcher__meta">
            {t("projects.meta", {
              members: projects.find((project) => project.key === currentKey)?.counts.members ?? 0,
              runners: projects.find((project) => project.key === currentKey)?.counts.runners ?? 0,
            })}
          </span>
        )}
      </button>
      {open ? (
        <div id={listId} role="menu" className="p-project-switcher__list">
          {projects.map((project, index) => (
            <button
              key={project.key}
              type="button"
              role="menuitem"
              aria-current={project.key === currentKey ? "true" : undefined}
              className="p-project-switcher__item"
              aria-selected={index === selectedIndex}
              onMouseEnter={() => setHighlight(index)}
              onClick={() => choose(project)}
            >
              <span className="p-project-switcher__item-name">{project.name}</span>
              <span className="p-project-switcher__meta">
                {project.role === null ? null : t(`projects.members.roles.${project.role}`)}
              </span>
              <span className="p-project-switcher__meta">
                {t("projects.meta", {
                  members: project.counts.members,
                  runners: project.counts.runners,
                })}
              </span>
            </button>
          ))}
        </div>
      ) : null}
      <ToastStack
        toasts={toast === null ? [] : [{ severity: "info", message: toast }]}
        onDismiss={() => setToast(null)}
      />
    </div>
  )
}
