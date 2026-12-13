import { useLocation, useNavigate } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useSetActiveWorkspace } from "../../api/readModels"
import { WorkspaceSwitcher } from "../../ui/primitives/WorkspaceSwitcher"
import type { WorkspaceSwitcherOption } from "../../ui/primitives/WorkspaceSwitcher"
import { useRouteWorkspace } from "./useRouteWorkspace"
import { pluralCategory } from "../../i18n/plural"

export const WorkspaceSwitcherHost = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const route = useRouteWorkspace()
  const setActiveWorkspace = useSetActiveWorkspace()
  const active = route.workspace
  if (active === null) return null

  const workspaces: WorkspaceSwitcherOption[] = route.workspaces.map((workspace) => ({
    key: workspace.key,
    name: workspace.name,
    roleLabel: t(`workspace.switcher.roles.${workspace.role}`),
    projectsLabel: t(`workspace.switcher.projects.${pluralCategory(workspace.projectCount)}`, {
      count: workspace.projectCount,
    }),
  }))

  return (
    <WorkspaceSwitcher
      workspaces={workspaces}
      activeKey={active.key}
      triggerName={t("workspace.switcher.trigger")}
      triggerRole={t(`workspace.switcher.roles.${active.role}`)}
      searchPlaceholder={t("workspace.switcher.searchPlaceholder")}
      emptyText={t("workspace.switcher.empty")}
      closeLabel={t("common.close")}
      onSelect={(workspaceKey) => {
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
      }}
    />
  )
}
