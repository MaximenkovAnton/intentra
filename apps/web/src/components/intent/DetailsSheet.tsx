import { useTranslation } from "react-i18next"
import { INTENT_PANELS, panelLabelKey } from "../../pages/intentScreen"
import type { IntentPanel } from "../../pages/intentScreen"
import type { ProjectRef } from "@intentra/contracts"
import { Button } from "../../ui/primitives/Button"
import { RunnerGroupsBlock } from "./RunnerGroupsBlock"
import { Sheet } from "../../ui/primitives/Sheet"

export type DetailsSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  intentId: string
  canEdit: boolean
  projects: readonly ProjectRef[]
  onPanel: (panel: IntentPanel) => void
}

export const DetailsSheet = ({
  open,
  onOpenChange,
  intentId,
  canEdit,
  projects,
  onPanel,
}: DetailsSheetProps) => {
  const { t } = useTranslation()

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("intentScreen.details.title")}
      closeLabel={t("common.close")}
    >
      <div className="p-intent-details">
        <nav className="p-intent-details__panels" aria-label={t("intentScreen.details.panels")}>
          {INTENT_PANELS.map((panel) => (
            <Button
              key={panel}
              variant="secondary"
              size="sm"
              onClick={() => {
                onPanel(panel)
                onOpenChange(false)
              }}
            >
              {t(panelLabelKey(panel))}
            </Button>
          ))}
        </nav>
        <RunnerGroupsBlock
          intentId={intentId}
          canEdit={canEdit}
          projects={projects}
          title={t("intentScreen.groups.title")}
        />
      </div>
    </Sheet>
  )
}
