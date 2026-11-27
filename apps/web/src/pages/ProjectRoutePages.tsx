import { useParams } from "@tanstack/react-router"
import { ProjectMembersPage } from "./ProjectMembersPage"
import { ProjectOverviewPage } from "./ProjectOverviewPage"
import { ProjectRunnersPage } from "./ProjectRunnersPage"
import { ProjectSettingsPage } from "./ProjectSettingsPage"
import { ProjectShellPage } from "./ProjectShellPage"

const useProjectKey = (): string | undefined =>
  (useParams({ strict: false }) as { key?: string }).key

export const ProjectLayoutRoute = () => {
  const projectKey = useProjectKey()
  return projectKey === undefined ? null : <ProjectShellPage projectKey={projectKey} />
}

export const ProjectOverviewRoute = () => {
  const projectKey = useProjectKey()
  return projectKey === undefined ? null : <ProjectOverviewPage projectKey={projectKey} />
}

export const ProjectMembersRoute = () => {
  const projectKey = useProjectKey()
  return projectKey === undefined ? null : <ProjectMembersPage projectKey={projectKey} />
}

export const ProjectSettingsRoute = () => {
  const projectKey = useProjectKey()
  return projectKey === undefined ? null : <ProjectSettingsPage projectKey={projectKey} />
}

export const ProjectRunnersRoute = () => {
  const projectKey = useProjectKey()
  return projectKey === undefined ? null : <ProjectRunnersPage projectKey={projectKey} />
}
