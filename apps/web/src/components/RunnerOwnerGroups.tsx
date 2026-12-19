import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { RunnerSummary } from "../api/types"
import { Badge, Button } from "../ui/primitives"

export type RunnerProjectGroup = {
  key: string
  name: string
  branch?: string | null
}

export type RunnerProjectGroupsProps = {
  projects: readonly RunnerProjectGroup[]
  items: readonly RunnerSummary[]
  renderRunner: (runner: RunnerSummary) => ReactNode
  canConnectProject?: (projectKey: string) => boolean
  onConnectProject?: (projectKey: string) => void
}

const projectState = (
  runners: readonly RunnerSummary[],
): "online" | "offline" | "missing" => {
  if (runners.length === 0) return "missing"
  return runners.some((runner) => runner.status === "online") ? "online" : "offline"
}

const stateTone = (state: "online" | "offline" | "missing") => {
  if (state === "online") return "success"
  if (state === "offline") return "danger"
  return "warning"
}

export const RunnerProjectGroups = ({
  projects,
  items,
  renderRunner,
  canConnectProject,
  onConnectProject,
}: RunnerProjectGroupsProps) => {
  const { t } = useTranslation()
  const active = items.filter((runner) => runner.revokedAt === null)
  const revoked = items.filter((runner) => runner.revokedAt !== null)

  return (
    <div className="runner-project-groups">
      {projects.map((project) => {
        const runners = active.filter((runner) =>
          (runner.projectKeys ?? []).includes(project.key),
        )
        const state = projectState(runners)
        return (
          <section
            className="p-screen__section runner-project-group"
            key={project.key}
            aria-labelledby={`runner-project-${project.key}`}
          >
            <header className="p-screen__header">
              <div className="p-screen__heading">
                <h3 id={`runner-project-${project.key}`} className="p-screen__section-title">
                  {project.name}
                </h3>
                <p className="p-screen__meta">
                  {project.key}
                  {project.branch === undefined || project.branch === null || project.branch === ""
                    ? null
                    : ` · ${project.branch}`}
                </p>
              </div>
              <div className="p-screen__toolbar">
                <Badge tone={stateTone(state)}>
                  {t(`runners.projectStates.${state}`)}
                </Badge>
                {state !== "online" &&
                canConnectProject?.(project.key) === true &&
                onConnectProject !== undefined ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onConnectProject(project.key)
                    }}
                  >
                    {state === "offline" ? t("runners.connectAgain") : t("runners.connect")}
                  </Button>
                ) : null}
              </div>
            </header>
            {runners.length === 0 ? (
              <p className="p-screen__meta">{t("runners.projectEmpty")}</p>
            ) : (
              <div className="p-screen__cards">{runners.map(renderRunner)}</div>
            )}
          </section>
        )
      })}
      {revoked.length === 0 ? null : (
        <details className="runner-revoked">
          <summary>{t("runners.revoked.title")}</summary>
          <p className="p-screen__meta">{t("runners.revoked.hint")}</p>
          <div className="p-screen__cards">{revoked.map(renderRunner)}</div>
        </details>
      )}
    </div>
  )
}
