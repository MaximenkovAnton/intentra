import { Link } from "@tanstack/react-router"
import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useProject, useUpdateProject } from "../api/queries"
import type { Project } from "../api/types"
import { canManage } from "../auth/permissions"
import { ConnectRunnerDialog } from "../components/ConnectRunnerDialog"
import { ProjectRunnersTable } from "../components/ProjectRunnersTable"
import { formatDateTime } from "../i18n/format"
import { useUnsavedWork } from "../pwa/unsavedWork"
import { Banner, Button, Input, Skeleton, Textarea } from "../ui/primitives"
import { useProjectContext, useProjectRunnersQuery } from "./ProjectShellPage"

const PROJECT_NAME_MAX_LENGTH = 120

const EditProjectForm = ({ project }: { project: Project }) => {
  const { t } = useTranslation()
  const updateProject = useUpdateProject()
  const apiErrorMessage = useApiErrorMessage()
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description ?? "")
  const [repoUrl, setRepoUrl] = useState(project.repoUrl ?? "")
  const [defaultBranch, setDefaultBranch] = useState(project.defaultBranch)
  const [error, setError] = useState<string | null>(null)
  const nameId = useId()
  const descriptionId = useId()
  const repoUrlId = useId()
  const branchId = useId()
  const dirty =
    name !== project.name ||
    description !== (project.description ?? "") ||
    repoUrl !== (project.repoUrl ?? "") ||
    defaultBranch !== project.defaultBranch
  useUnsavedWork(dirty)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName === "") {
      setError(t("projects.form.nameRequired"))
      return
    }
    if (trimmedName.length > PROJECT_NAME_MAX_LENGTH) {
      setError(t("projects.form.nameTooLong"))
      return
    }
    setError(null)
    const trimmedDescription = description.trim()
    const trimmedRepoUrl = repoUrl.trim()
    const trimmedBranch = defaultBranch.trim()
    updateProject.mutate({
      key: project.key,
      input: {
        name: trimmedName,
        description: trimmedDescription === "" ? null : trimmedDescription,
        repoUrl: trimmedRepoUrl === "" ? null : trimmedRepoUrl,
        defaultBranch: trimmedBranch === "" ? project.defaultBranch : trimmedBranch,
      },
    })
  }

  return (
    <form className="p-screen__section" onSubmit={handleSubmit} noValidate>
      <Input
        id={nameId}
        label={t("projects.name")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={error ?? undefined}
      />
      <Textarea
        id={descriptionId}
        label={t("projects.description")}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <Input
        id={repoUrlId}
        label={t("projects.repoUrl")}
        value={repoUrl}
        onChange={(event) => setRepoUrl(event.target.value)}
        inputMode="url"
      />
      <Input
        id={branchId}
        label={t("projects.defaultBranch")}
        value={defaultBranch}
        onChange={(event) => setDefaultBranch(event.target.value)}
      />
      {updateProject.isError ? (
        <Banner severity="actionError">{apiErrorMessage(updateProject.error)}</Banner>
      ) : null}
      {updateProject.isSuccess ? (
        <Banner severity="success">{t("projects.settings.renamed")}</Banner>
      ) : null}
      <div className="p-screen__actions">
        <Button type="submit" disabled={updateProject.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  )
}

export const ProjectSettingsPage = ({ projectKey }: { projectKey: string }) => {
  const { t, i18n } = useTranslation()
  const project = useProject(projectKey)
  const context = useProjectContext(projectKey)
  const projectRunners = useProjectRunnersQuery()
  const apiErrorMessage = useApiErrorMessage()
  const locale = i18n.resolvedLanguage ?? "ru"
  const manage = canManage(context.access)
  const [connectOpen, setConnectOpen] = useState(false)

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
          {apiErrorMessage(project.error)}
        </Banner>
      </div>
    )
  }

  return (
    <section className="p-screen__section" aria-labelledby="project-settings-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h2 id="project-settings-title">{t("projects.settings.title")}</h2>
        </div>
      </header>
      {manage ? (
        <>
          <EditProjectForm project={project.data} />
          <p className="p-screen__meta">{t("projects.settings.descriptionHint")}</p>
        </>
      ) : (
        <>
          <p className="p-screen__meta">{t("projects.settings.readOnly")}</p>
          <dl className="facts">
            <dt>{t("projects.name")}</dt>
            <dd>{project.data.name}</dd>
            <dt>{t("projects.description")}</dt>
            <dd>{project.data.description ?? t("common.notAvailable")}</dd>
            <dt>{t("projects.repoUrl")}</dt>
            <dd>{project.data.repoUrl ?? t("common.notAvailable")}</dd>
            <dt>{t("projects.defaultBranch")}</dt>
            <dd>{project.data.defaultBranch}</dd>
            <dt>{t("projects.overview.createdLabel")}</dt>
            <dd>{formatDateTime(project.data.createdAt, locale)}</dd>
          </dl>
        </>
      )}
      <section className="p-screen__section" aria-labelledby="project-settings-runners-title">
        <header className="p-screen__header">
          <div className="p-screen__heading">
            <h2 id="project-settings-runners-title">{t("projects.settings.runnersTitle")}</h2>
            <p className="p-screen__meta">{t("projects.settings.runnersHint")}</p>
          </div>
          <div className="p-screen__toolbar">
            {manage && context.project !== null ? (
              <Button
                size="sm"
                onClick={() => {
                  setConnectOpen(true)
                }}
              >
                {t("runners.connect")}
              </Button>
            ) : null}
            <Link
              className="p-button p-button--secondary p-button--sm"
              to="/projects/$key/runners"
              params={{ key: projectKey }}
            >
              {t("projects.settings.openRunners")}
            </Link>
          </div>
        </header>
        {projectRunners.status === "pending" ? <Skeleton lines={2} /> : null}
        {projectRunners.status === "error" ? (
          <Banner
            severity="actionError"
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void projectRunners.refetch()}
              >
                {t("projects.retry")}
              </Button>
            }
          >
            {t("projects.settings.runnersError")}
          </Banner>
        ) : null}
        {projectRunners.status === "success" ? (
          projectRunners.data.items.length === 0 ? (
            <p className="p-screen__meta">{t("projects.settings.noRunners")}</p>
          ) : (
            <ProjectRunnersTable projectKey={projectKey} runners={projectRunners.data.items} />
          )
        ) : null}
      </section>
      {connectOpen && context.project !== null ? (
        <ConnectRunnerDialog
          open
          onOpenChange={(next) => {
            if (!next) setConnectOpen(false)
          }}
          projects={[context.project]}
        />
      ) : null}
    </section>
  )
}
