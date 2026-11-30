import { useNavigate, useRouterState } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useUpdateMe } from "../../api/readModels"
import type { ProjectAccess } from "../../auth/permissions"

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
  onSwitch?: () => void
  className?: string
}

/**
 * The project list lives inside the account menu. Choosing a project persists the
 * context through `PATCH /api/auth/me` (the same contract the shell always had) and
 * closes the menu; project-owned surfaces also move to the chosen project.
 */
export const ProjectSwitcher = ({
  projects,
  currentKey,
  onSwitch,
  className,
}: ProjectSwitcherProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const updateMe = useUpdateMe()

  const choose = (project: ProjectSummary) => {
    onSwitch?.()
    updateMe.mutate({ activeProject: project.key })
    if (pathname.startsWith("/projects")) {
      void navigate({ to: "/projects/$key", params: { key: project.key } })
    }
  }

  if (projects.length === 0) return null

  return (
    <section className={["p-project-switcher", className].filter(Boolean).join(" ")}>
      <h3 className="p-usermenu__section-title">{t("userMenu.project")}</h3>
      <ul className="p-project-switcher__list">
        {projects.map((project) => (
          <li key={project.key}>
            <button
              type="button"
              className="p-project-switcher__item"
              aria-current={project.key === currentKey ? "true" : undefined}
              onClick={() => choose(project)}
            >
              <span className="p-project-switcher__item-name">{project.name}</span>
              <span className="p-project-switcher__item-meta">
                {project.role === null ? null : t(`projects.members.roles.${project.role}`)}
                <span className="p-project-switcher__meta">
                  {t("projects.meta", {
                    members: project.counts.members,
                    runners: project.counts.runners,
                  })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
