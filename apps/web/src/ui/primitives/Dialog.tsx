import * as DialogPrimitive from "@radix-ui/react-dialog"
import { useEffect, useRef } from "react"
import type { ReactNode } from "react"
import { XIcon } from "../icons/icons"
import { useModalLayer } from "./modalStack"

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
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)
  useModalLayer(open)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    if (!open && wasOpenRef.current) {
      openerRef.current?.focus()
      openerRef.current = null
    }
    wasOpenRef.current = open
  }, [open])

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
