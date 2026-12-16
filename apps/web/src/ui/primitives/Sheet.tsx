import * as DialogPrimitive from "@radix-ui/react-dialog"
import { useEffect, useState } from "react"
import type { ReactNode } from "react"
import { XIcon } from "../icons/icons"
import { useModalLayer } from "./modalStack"
import { useFocusReturn } from "./useFocusReturn"

export type SheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  children: ReactNode
  closeLabel: string
  footer?: ReactNode
  side?: "right"
}

const DIALOG_MIN_WIDTH = 768
const MOBILE_QUERY = "(max-width: 767px)"

export const Sheet = ({
  open,
  onOpenChange,
  title,
  children,
  closeLabel,
  footer,
  side,
}: SheetProps) => {
  const [isBottomSheet, setIsBottomSheet] = useState(false)
  useModalLayer(open)
  useFocusReturn(open)

  useEffect(() => {
    const mediaQuery = window.matchMedia(MOBILE_QUERY)
    const update = () => {
      setIsBottomSheet(mediaQuery.matches || window.innerWidth < DIALOG_MIN_WIDTH)
    }
    update()
    mediaQuery.addEventListener("change", update)
    return () => {
      mediaQuery.removeEventListener("change", update)
    }
  }, [])

  const isSideSheet = !isBottomSheet && side === "right"

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="p-dialog__overlay" />
        <div
          className={
            isBottomSheet
              ? "p-sheet p-sheet--bottom"
              : isSideSheet
                ? "p-sheet p-sheet--side"
                : "p-sheet"
          }
        >
          <DialogPrimitive.Content className="p-dialog__content" aria-modal={true}>
            {isSideSheet ? null : <span className="p-sheet__handle" aria-hidden="true" />}
            <div className="p-dialog__header">
              <DialogPrimitive.Title className="p-dialog__title">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close className="p-dialog__close" aria-label={closeLabel}>
                <XIcon />
              </DialogPrimitive.Close>
            </div>
            <div className="p-dialog__body">{children}</div>
            {footer === undefined ? null : <div className="p-dialog__footer">{footer}</div>}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
