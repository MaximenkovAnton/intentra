import * as DialogPrimitive from "@radix-ui/react-dialog"
import { useEffect, useRef, useState } from "react"
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react"
import { XIcon } from "../icons/icons"
import { useModalLayer } from "./modalStack"
import { useOverlayHistory } from "./overlayHistory"
import { useFocusReturn } from "./useFocusReturn"

export type SheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  children: ReactNode
  closeLabel: string
  footer?: ReactNode
  initialFocusRef?: RefObject<HTMLElement | null>
}

const PHONE_MIN_WIDTH = 768
const DESKTOP_MIN_WIDTH = 1200
const PHONE_QUERY = "(max-width: 767px)"
const DESKTOP_QUERY = "(min-width: 1200px)"

type SheetPlacement = "bottom" | "center" | "side"

const SWIPE_CLOSE_PX = 80

const readPlacement = (): SheetPlacement => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "center"
  const isPhone = window.matchMedia(PHONE_QUERY).matches || window.innerWidth < PHONE_MIN_WIDTH
  if (isPhone) return "bottom"
  const isDesktop =
    window.matchMedia(DESKTOP_QUERY).matches || window.innerWidth >= DESKTOP_MIN_WIDTH
  return isDesktop ? "side" : "center"
}

const isInteractive = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest(
    'button, a, input, textarea, select, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="radio"], [role="switch"]',
  ) !== null

export const Sheet = ({
  open,
  onOpenChange,
  title,
  children,
  closeLabel,
  footer,
  initialFocusRef,
}: SheetProps) => {
  const [placement, setPlacement] = useState<SheetPlacement>(readPlacement)
  const [dragOffset, setDragOffset] = useState(0)
  const dragRef = useRef<{ pointerId: number; startY: number } | null>(null)
  useModalLayer(open)
  useOverlayHistory(open, () => onOpenChange(false))
  useFocusReturn(open)

  useEffect(() => {
    const phone = window.matchMedia(PHONE_QUERY)
    const desktop = window.matchMedia(DESKTOP_QUERY)
    const update = () => {
      const isPhone = phone.matches || window.innerWidth < PHONE_MIN_WIDTH
      const isDesktop = desktop.matches || window.innerWidth >= DESKTOP_MIN_WIDTH
      setPlacement(isPhone ? "bottom" : isDesktop ? "side" : "center")
    }
    update()
    phone.addEventListener("change", update)
    desktop.addEventListener("change", update)
    return () => {
      phone.removeEventListener("change", update)
      desktop.removeEventListener("change", update)
    }
  }, [])

  const isBottomSheet = placement === "bottom"

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isBottomSheet || isInteractive(event.target)) return
    if (event.pointerType === "mouse" && event.button !== 0) return
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    setDragOffset(Math.max(0, event.clientY - drag.startY))
  }

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    const delta = Math.max(0, event.clientY - drag.startY)
    setDragOffset(0)
    if (delta >= SWIPE_CLOSE_PX) onOpenChange(false)
  }

  const cancelDrag = () => {
    dragRef.current = null
    setDragOffset(0)
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="p-dialog__overlay" />
        <div
          className={`p-sheet p-sheet--${placement}`}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={cancelDrag}
        >
          <DialogPrimitive.Content
            className="p-dialog__content"
            aria-modal={true}
            onOpenAutoFocus={(event) => {
              const target = initialFocusRef?.current
              if (target === null || target === undefined) return
              event.preventDefault()
              target.focus()
            }}
            style={dragOffset > 0 ? { transform: `translateY(${dragOffset}px)` } : undefined}
          >
            {isBottomSheet ? <span className="p-sheet__handle" aria-hidden="true" /> : null}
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
