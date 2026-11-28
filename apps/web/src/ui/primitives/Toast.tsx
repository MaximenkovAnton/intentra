import { useEffect, useRef } from "react"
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

  useEffect(() => {
    dismissRef.current = onDismiss
  }, [onDismiss])

  useEffect(() => {
    if (!shouldAutoDismiss) {
      return undefined
    }
    const timer = window.setTimeout(() => {
      dismissRef.current?.()
    }, RELEASE_AFTER_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [shouldAutoDismiss])

  return (
    <div className={`p-toast p-toast--${severity}`} role={isStatus ? "status" : "alert"}>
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
          onClick={onDismiss}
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
