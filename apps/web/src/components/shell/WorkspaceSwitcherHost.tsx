import { useTranslation } from "react-i18next"
import { useMeContext, useSetActiveWorkspace } from "../../api/readModels"
import { WorkspaceSwitcher } from "../../ui/primitives"
import type { WorkspaceSwitcherOption } from "../../ui/primitives"

export const WorkspaceSwitcherHost = () => {
  const { t } = useTranslation()
  const context = useMeContext()
  const setActiveWorkspace = useSetActiveWorkspace()
  const active = context.data?.activeWorkspace
  if (active === undefined || active === null) return null

  const workspaces: WorkspaceSwitcherOption[] = (context.data?.workspaces ?? []).map(
    (workspace) => ({
      key: workspace.key,
      name: workspace.name,
      roleLabel: t(`workspace.switcher.roles.${workspace.role}`),
    }),
  )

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
        setActiveWorkspace.mutate({ workspaceKey })
      }}
    />
  )
}
