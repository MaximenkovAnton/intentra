import type { CSSProperties } from "react"

export type OrbSize = "xs" | "sm" | "md" | "lg"

export type OrbProps = {
  size?: OrbSize
  className?: string
}

const sizeTokens: Record<OrbSize, string> = {
  xs: "var(--space-4)",
  sm: "var(--space-5)",
  md: "var(--space-6)",
  lg: "var(--space-8)",
}

export const Orb = ({ size = "md", className }: OrbProps) => {
  const classes = ["p-orb", `p-orb--${size}`, className].filter(Boolean).join(" ")
  const style: CSSProperties = {
    display: "inline-block",
    inlineSize: sizeTokens[size],
    blockSize: sizeTokens[size],
    borderRadius: "var(--radius-full)",
    background:
      "radial-gradient(circle at 36% 32%, var(--color-orb-highlight) 0%, var(--color-accent) 30%, var(--color-accent-strong) 66%, transparent 70%)",
    boxShadow: "inset 0 0 0 1px var(--color-accent)",
  }

  return <span className={classes} style={style} aria-hidden="true" />
}
