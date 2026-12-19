import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useAcceptIntent } from "../../api/queries"
import { pluralCategory } from "../../i18n/plural"
import { ConfirmDialog } from "../../ui/primitives/ConfirmDialog"

export type AcceptChecksSummary = {
  passed: number
  total: number
}

export type AcceptIntentDialogProps = {
  intentId: string
  intentTitle: string
  branch: string | null
  changedFiles: number
  checks: AcceptChecksSummary | null
  onClose: () => void
}

export const AcceptIntentDialog = ({
  intentId,
  intentTitle,
  branch,
  changedFiles,
  checks,
  onClose,
}: AcceptIntentDialogProps) => {
  const { t } = useTranslation()
  const accept = useAcceptIntent(intentId)
  const apiErrorMessage = useApiErrorMessage()

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t("intentScreen.accept.title")}
      closeLabel={t("common.close")}
      confirmLabel={t("intentScreen.accept.confirm")}
      cancelLabel={t("intentScreen.accept.cancel")}
      confirmVariant="primary"
      size="md"
      pending={accept.isPending}
      error={accept.isError ? apiErrorMessage(accept.error) : undefined}
      onConfirm={() => {
        accept.mutate(undefined, { onSuccess: () => onClose() })
      }}
    >
      <p>
        {branch === null
          ? t("intentScreen.accept.bodyNoBranch", { title: intentTitle })
          : t("intentScreen.accept.body", { title: intentTitle, branch })}
      </p>
      <p className="muted">
        {t(`intentScreen.accept.files.${pluralCategory(changedFiles)}`, { count: changedFiles })}
        {" · "}
        {checks === null
          ? t("intentScreen.accept.checksEmpty")
          : t("intentScreen.accept.checks", { passed: checks.passed, total: checks.total })}
      </p>
    </ConfirmDialog>
  )
}
