import type { BadgeTone } from "./Badge"

export type StatusDotTone = BadgeTone

export type StatusDotProps = {
  tone: StatusDotTone
  label?: string
  size?: "sm" | "md" | "lg"
  pulse?: boolean
  className?: string
}

export const StatusDot = ({
  tone,
  label,
  size = "md",
  pulse = false,
  className,
}: StatusDotProps) => {
  const dotClasses = [
    "p-dot",
    `p-dot--${tone}`,
    size === "sm" ? "p-dot--sm" : size === "lg" ? "p-dot--lg" : undefined,
    pulse ? "p-dot--pulse" : undefined,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <span className={["p-status-dot", className].filter(Boolean).join(" ")}>
      <span className={dotClasses} aria-hidden="true" />
      {label === undefined || label === "" ? null : (
        <span className="p-visually-hidden">{label}</span>
      )}
    </span>
  )
}
