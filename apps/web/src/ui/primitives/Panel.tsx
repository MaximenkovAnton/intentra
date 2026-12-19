import * as DialogPrimitive from "@radix-ui/react-dialog"
import type { ReactNode } from "react"
import { ChevronLeftIcon, XIcon } from "../icons/icons"
import { useModalLayer } from "./modalStack"
import { useFocusReturn } from "./useFocusReturn"

export type PanelProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  closeLabel: string
  children: ReactNode
  footer?: ReactNode
}

export const Panel = ({
  open,
  onOpenChange,
  title,
  closeLabel,
  children,
  footer,
}: PanelProps) => {
  useModalLayer(open)
  useFocusReturn(open)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="p-dialog__overlay" />
        <DialogPrimitive.Content className="p-panel" aria-modal={true}>
          <div className="p-panel__header">
            <DialogPrimitive.Close className="p-panel__back" aria-label={closeLabel}>
              <ChevronLeftIcon />
            </DialogPrimitive.Close>
            <DialogPrimitive.Title className="p-panel__title">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="p-panel__close p-dialog__close" aria-label={closeLabel}>
              <XIcon />
            </DialogPrimitive.Close>
          </div>
          <div className="p-panel__body">{children}</div>
          {footer === undefined ? null : <div className="p-panel__footer">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
