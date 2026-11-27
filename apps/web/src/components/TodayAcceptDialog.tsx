import { useTranslation } from "react-i18next"
import { useAcceptIntent } from "../api/queries"
import type { IntentSummary } from "../api/types"
import { Button, Dialog } from "../ui/primitives"

type TodayAcceptDialogProps = {
  intent: IntentSummary
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const TodayAcceptDialog = ({
  intent,
  open,
  onOpenChange,
}: TodayAcceptDialogProps) => {
  const { t } = useTranslation()
  const accept = useAcceptIntent(intent.id)

  const handleConfirm = () => {
    accept.mutate(undefined, {
      onSuccess: () => {
        onOpenChange(false)
      },
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("today.acceptTitle")}
      closeLabel={t("common.close")}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={accept.isPending}
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={accept.isPending}
            onClick={handleConfirm}
          >
            {t("today.accept")}
          </Button>
        </>
      }
    >
      <p>{t("today.acceptConfirm")}</p>
    </Dialog>
  )
}
