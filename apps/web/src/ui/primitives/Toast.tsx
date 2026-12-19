import { useCallback, useEffect, useRef, useState } from "react"
import { XIcon } from "../icons/icons"

export type ToastSeverity = "success" | "info" | "warning" | "danger"

export type ToastProps = {
  severity: ToastSeverity
  message: string
  action?: { label: string; onClick: () => void; id?: string }
  onDismiss?: () => void
  dismissLabel?: string
  autoDismiss?: boolean
}

const RELEASE_AFTER_MS = 4000
const EXIT_MS = 120

export const Toast = ({
  severity,
  message,
  action,
  onDismiss,
  dismissLabel,
  autoDismiss,
}: ToastProps) => {
  const isStatus = severity === "success" || severity === "info"
  const shouldAutoDismiss = isStatus && action === undefined && autoDismiss !== false
  const dismissRef = useRef(onDismiss)
  const closingRef = useRef(false)
  const exitTimerRef = useRef<number | undefined>(undefined)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    dismissRef.current = onDismiss
  }, [onDismiss])

  const requestDismiss = useCallback(() => {
    if (closingRef.current || dismissRef.current === undefined) return
    closingRef.current = true
    setClosing(true)
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "off"
    exitTimerRef.current = window.setTimeout(
      () => {
        dismissRef.current?.()
      },
      reduced ? 0 : EXIT_MS,
    )
  }, [])

  useEffect(() => {
    if (!shouldAutoDismiss) {
      return undefined
    }
    const timer = window.setTimeout(requestDismiss, RELEASE_AFTER_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [requestDismiss, shouldAutoDismiss])

  useEffect(
    () => () => {
      if (exitTimerRef.current !== undefined) window.clearTimeout(exitTimerRef.current)
    },
    [],
  )

  return (
    <div
      className={`p-toast p-toast--${severity}`}
      data-state={closing ? "closed" : "open"}
      role={isStatus ? "status" : "alert"}
    >
      <span className="p-toast__message">{message}</span>
      {action === undefined ? null : (
        <button type="button" className="p-toast__action" id={action.id} onClick={action.onClick}>
          {action.label}
        </button>
      )}
      {onDismiss === undefined ? null : (
        <button
          type="button"
          className="p-toast__close"
          aria-label={dismissLabel}
          onClick={requestDismiss}
        >
          <XIcon />
        </button>
      )}
    </div>
  )
}

type ToastStackProps = {
  toasts: ToastProps[]
  onDismiss: (index: number) => void
}

export const ToastStack = ({ toasts, onDismiss }: ToastStackProps) => (
  <div className="p-toasts">
    {toasts.slice(0, 3).map((toast, index) => (
      <Toast
        key={`${toast.severity}-${String(index)}`}
        {...toast}
        onDismiss={() => {
          onDismiss(index)
        }}
      />
    ))}
  </div>
)
