import { useBlocker, useRouter } from "@tanstack/react-router"
import type { ShouldBlockFn } from "@tanstack/react-router"
import { useCallback } from "react"
import { closeTopOverlay } from "../../ui/primitives/overlayHistory"

const OverlayHistoryBlocker = () => {
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ action }) => {
      if (action === "PUSH" || action === "REPLACE") return false
      return closeTopOverlay()
    },
    [],
  )

  // The app owns the unsaved-work beforeunload guard; this blocker only handles history.
  useBlocker({ shouldBlockFn, enableBeforeUnload: false })

  return null
}

export const OverlayHistoryRoot = () => {
  const router = useRouter({ warn: false })
  if (!router) return null
  return <OverlayHistoryBlocker />
}
