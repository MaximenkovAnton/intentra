import { useRef } from "react"
import type { ReactNode } from "react"
import { Button } from "./Button"
import { Dialog } from "./Dialog"

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  closeLabel: string
  children: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  confirmVariant?: "primary" | "danger"
  size?: "sm" | "md"
  pending?: boolean
  error?: ReactNode
}

export const ConfirmDialog = ({
  open,
  onOpenChange,
  title,
  closeLabel,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  confirmVariant = "danger",
  size = "sm",
  pending = false,
  error,
}: ConfirmDialogProps) => {
  const safeActionRef = useRef<HTMLButtonElement>(null)

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      closeLabel={closeLabel}
      size={size}
      topLayer
      initialFocusRef={safeActionRef}
      footer={
        <>
          <Button
            ref={safeActionRef}
            variant="secondary"
            disabled={pending}
            onClick={() => {
              onOpenChange(false)
            }}
          >
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {error === undefined ? null : (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
