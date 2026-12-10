import { useEffect, useState } from "react"

type ElementRef = { readonly current: HTMLElement | null }

export type ListboxDisclosure = {
  open: boolean
  setOpen: (open: boolean) => void
  close: () => void
}

export const useListboxDisclosure = (
  rootRef: ElementRef,
  triggerRef: ElementRef,
): ListboxDisclosure => {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node) !== true) setOpen(false)
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
    }
  }, [open, rootRef])

  useEffect(() => {
    if (!open) return
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (rootRef.current?.contains(event.target as Node) !== true) return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    window.addEventListener("keydown", handleEscape, { capture: true })
    return () => {
      window.removeEventListener("keydown", handleEscape, { capture: true })
    }
  }, [open, rootRef, triggerRef])

  return {
    open,
    setOpen,
    close: () => {
      setOpen(false)
      triggerRef.current?.focus()
    },
  }
}
