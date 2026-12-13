import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import { Dialog } from "../../ui/primitives"

const SHORTCUTS = [
  { keys: "/", labelKey: "shortcuts.palette" },
  { keys: "Cmd/Ctrl + K", labelKey: "shortcuts.palette" },
  { keys: "?", labelKey: "shortcuts.help" },
] as const

type ShortcutsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const ShortcutsDialog = ({ open, onOpenChange }: ShortcutsDialogProps) => {
  const { t } = useTranslation()

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("shortcuts.title")}
      closeLabel={t("common.close")}
    >
      <dl className="facts">
        {SHORTCUTS.map((shortcut) => (
          <Fragment key={shortcut.keys}>
            <dt>
              <kbd>{shortcut.keys}</kbd>
            </dt>
            <dd>{t(shortcut.labelKey)}</dd>
          </Fragment>
        ))}
      </dl>
    </Dialog>
  )
}
