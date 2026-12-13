import * as DialogPrimitive from "@radix-ui/react-dialog"
import type { ReactNode } from "react"
import { XIcon } from "../icons/icons"
import { useModalLayer } from "./modalStack"
import { useFocusReturn } from "./useFocusReturn"

export type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  children: ReactNode
  closeLabel: string
  footer?: ReactNode
}

export const Dialog = ({
  open,
  onOpenChange,
  title,
  children,
  closeLabel,
  footer,
}: DialogProps) => {
  useModalLayer(open)
  useFocusReturn(open)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="p-dialog__overlay" />
        <DialogPrimitive.Content className="p-dialog__content" aria-modal={true}>
          <div className="p-dialog__header">
            <DialogPrimitive.Title className="p-dialog__title">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="p-dialog__close" aria-label={closeLabel}>
              <XIcon />
            </DialogPrimitive.Close>
          </div>
          <div className="p-dialog__body">{children}</div>
          {footer === undefined ? null : <div className="p-dialog__footer">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
