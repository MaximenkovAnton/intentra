import { useEffect, useRef } from "react"

export const useFocusReturn = (open: boolean): void => {
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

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
}
