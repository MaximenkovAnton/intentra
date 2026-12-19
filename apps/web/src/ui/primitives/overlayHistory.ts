import { useEffect, useRef } from "react"

type OverlayEntry = {
  close: () => void
}

const overlayStack: OverlayEntry[] = []

export const registerOverlay = (close: () => void): (() => void) => {
  const entry: OverlayEntry = { close }
  overlayStack.push(entry)
  return () => {
    const index = overlayStack.lastIndexOf(entry)
    if (index !== -1) overlayStack.splice(index, 1)
  }
}

export const closeTopOverlay = (): boolean => {
  const entry = overlayStack[overlayStack.length - 1]
  if (entry === undefined) return false
  entry.close()
  return true
}

export const openOverlayCount = (): number => overlayStack.length

export const useOverlayHistory = (open: boolean, onClose: () => void): void => {
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    return registerOverlay(() => closeRef.current())
  }, [open])
}
