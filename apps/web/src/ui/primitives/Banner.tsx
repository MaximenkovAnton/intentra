import type { ReactNode } from "react"
import { XIcon } from "../icons/icons"

export type BannerSeverity = "info" | "warning" | "danger" | "success" | "actionError"

export type BannerProps = {
  severity: BannerSeverity
  children: ReactNode
  action?: ReactNode
  onDismiss?: () => void
  dismissLabel?: string
}

export const Banner = ({
  severity,
  children,
  action,
  onDismiss,
  dismissLabel,
}: BannerProps) => (
  <div
    className={`p-banner p-banner--${severity}`}
    role={severity === "actionError" ? "alert" : "status"}
  >
    <span className="p-banner__content">{children}</span>
    {action === undefined ? null : <span className="p-banner__action">{action}</span>}
    {onDismiss === undefined ? null : (
      <button
        type="button"
        className="p-banner__dismiss"
        aria-label={dismissLabel}
        onClick={onDismiss}
      >
        <XIcon />
      </button>
    )}
  </div>
)
