import * as DialogPrimitive from "@radix-ui/react-dialog"
import type { ReactNode, RefObject } from "react"
import { XIcon } from "../icons/icons"
import { useModalLayer } from "./modalStack"
import { useOverlayHistory } from "./overlayHistory"
import { useFocusReturn } from "./useFocusReturn"

export type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  children: ReactNode
  closeLabel: string
  footer?: ReactNode
  initialFocusRef?: RefObject<HTMLElement | null>
  size?: "sm" | "md"
  /** `palette` renders the command palette as its own surface anchored below the top bar. */
  variant?: "dialog" | "palette"
  /** Renders the dialog above an open panel or sheet, as the mock top layer does. */
  topLayer?: boolean
}

export const Dialog = ({
  open,
  onOpenChange,
  title,
  children,
  closeLabel,
  footer,
  initialFocusRef,
  size = "md",
  variant = "dialog",
  topLayer = false,
}: DialogProps) => {
  useModalLayer(open)
  useOverlayHistory(open, () => onOpenChange(false))
  useFocusReturn(open)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={topLayer ? "p-dialog__overlay p-dialog__overlay--top" : "p-dialog__overlay"}
        />
        <DialogPrimitive.Content
          className={
            variant === "palette"
              ? "p-palette-surface"
              : `p-dialog__content p-dialog__content--${size}${topLayer ? " p-dialog__content--top" : ""}`
          }
          aria-modal={true}
          onOpenAutoFocus={(event) => {
            const target = initialFocusRef?.current
            if (target === null || target === undefined) return
            event.preventDefault()
            target.focus()
          }}
        >
          {variant === "palette" ? (
            <DialogPrimitive.Title className="p-visually-hidden">{title}</DialogPrimitive.Title>
          ) : (
            <div className="p-dialog__header">
              <DialogPrimitive.Title className="p-dialog__title">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close className="p-dialog__close" aria-label={closeLabel}>
                <XIcon />
              </DialogPrimitive.Close>
            </div>
          )}
          <div className="p-dialog__body">{children}</div>
          {variant === "palette" || footer === undefined ? null : (
            <div className="p-dialog__footer">{footer}</div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
