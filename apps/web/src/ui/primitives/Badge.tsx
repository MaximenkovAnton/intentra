import type { ReactNode } from "react"
import type { Tone } from "../status"

export type BadgeTone = Tone

export type BadgeProps = {
  tone: BadgeTone
  children: ReactNode
  className?: string
}

export const Badge = ({ tone, children, className }: BadgeProps) => (
  <span className={["p-badge", `p-badge--${tone}`, className].filter(Boolean).join(" ")}>
    {children}
  </span>
)
