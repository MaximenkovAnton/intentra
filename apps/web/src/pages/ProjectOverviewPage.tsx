import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useProject } from "../api/queries"
import { useIntentList } from "../api/readModels"
import { formatDateTime } from "../i18n/format"
import { intentTone } from "../ui/status"
import { Badge, Banner, Button, Skeleton } from "../ui/primitives"
import { useProjectContext, useProjectRunnersQuery } from "./ProjectShellPage"

const httpUrl = (value: string | null): string | null => {
  if (value === null) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null
  } catch {
    return null
  }
}

export const ProjectOverviewPage = ({ projectKey }: { projectKey: string }) => {
  const { t, i18n } = useTranslation()
  const project = useProject(projectKey)
  const context = useProjectContext(projectKey)
  const projectRunners = useProjectRunnersQuery()
  const intents = useIntentList({ project: projectKey, limit: 5 })
  const apiErrorMessage = useApiErrorMessage()
  const locale = i18n.resolvedLanguage ?? "ru"

  if (project.isPending) {
    return (
      <div className="p-screen__section" aria-busy="true">
        <Skeleton lines={4} />
      </div>
    )
  }

  if (project.isError) {
    return (
      <div className="p-screen__section">
        <Banner
          severity="actionError"
          action={
            <Button variant="secondary" size="sm" onClick={() => void project.refetch()}>
              {t("projects.retry")}
            </Button>
          }
        >
          {t("projects.loadError")}
        </Banner>
      </div>
    )
  }

  const roleLabel =
    context.access === null ? t("common.notAvailable") : t(`projects.members.roles.${context.access}`)
  const repoUrl = httpUrl(project.data.repoUrl)

  return (
    <section className="p-screen__section" aria-labelledby="project-overview-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h2 id="project-overview-title">{t("projects.overview.title")}</h2>
          <p className="p-screen__meta">
            {t("projects.overviewMeta", {
              members: context.project?.counts.members ?? 0,
              intents: context.project?.counts.intents ?? 0,
              runners: context.project?.counts.runners ?? 0,
            })}
          </p>
        </div>
      </header>
      {projectRunners.status === "success" &&
      projectRunners.data.items.filter((runner) => runner.revokedAt === null).length === 0 ? (
        <Banner
          severity="warning"
          action={
            <Link
              className="p-button p-button--secondary p-button--sm"
              to="/projects/$key/runners"
              params={{ key: projectKey }}
            >
              {t("runners.connect")}
            </Link>
          }
        >
          {t("projects.overview.noRunner", { key: projectKey })}
        </Banner>
      ) : null}
      <p className="p-screen__meta">
        {project.data.description ?? t("projects.overview.descriptionMissing")}
      </p>
      <dl className="facts">
        <dt>{t("projects.overview.repoLabel")}</dt>
        <dd>
          {repoUrl === null ? (
            t("common.notAvailable")
          ) : (
            <a href={repoUrl} target="_blank" rel="noopener noreferrer">
              {repoUrl}
            </a>
          )}
        </dd>
        <dt>{t("projects.overview.branchLabel")}</dt>
        <dd>{project.data.defaultBranch}</dd>
        <dt>{t("projects.overview.createdLabel")}</dt>
        <dd>{formatDateTime(project.data.createdAt, locale)}</dd>
        <dt>{t("projects.overview.roleLabel")}</dt>
        <dd>{roleLabel}</dd>
      </dl>
      <section className="p-screen__section" aria-labelledby="project-recent-intents-title">
        <h3 id="project-recent-intents-title" className="p-screen__section-title">
          {t("projects.overview.recentIntents")}
        </h3>
        {intents.isPending ? <Skeleton lines={3} /> : null}
        {intents.isError ? (
          <Banner
            severity="actionError"
            action={
              <Button variant="secondary" size="sm" onClick={() => void intents.refetch()}>
                {t("projects.retry")}
              </Button>
            }
          >
            {apiErrorMessage(intents.error)}
          </Banner>
        ) : null}
        {intents.isSuccess ? (
          intents.data.items.length === 0 ? (
            <p className="p-screen__meta">{t("projects.overview.noIntents")}</p>
          ) : (
            <ul className="p-screen__rows">
              {intents.data.items.map((intent) => (
                <li key={intent.id} className="p-list-row">
                  <Link
                    className="p-list-row__title"
                    to="/intents/$id"
                    params={{ id: intent.id }}
                  >
                    {intent.title}
                  </Link>
                  <Badge tone={intentTone(intent.status)}>
                    {t(`intents.statuses.${intent.status}`)}
                  </Badge>
                  <span className="p-list-row__meta">
                    {formatDateTime(intent.createdAt, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>
    </section>
  )
}
