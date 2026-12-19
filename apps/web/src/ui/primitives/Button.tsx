import type { MouseEvent, ReactNode, Ref } from "react"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "memory"
export type ButtonSize = "sm" | "md" | "lg"

export type ButtonProps = {
  children: ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  disabled?: boolean
  icon?: ReactNode
  type?: "button" | "submit"
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void
  className?: string
  "aria-label"?: string
  ref?: Ref<HTMLButtonElement>
}

export const Button = ({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  type = "button",
  onClick,
  className,
  "aria-label": ariaLabel,
  ref,
}: ButtonProps) => {
  const classes = ["p-button", `p-button--${variant}`, `p-button--${size}`, className]
    .filter(Boolean)
    .join(" ")

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault()
      return
    }
    onClick?.(event)
  }

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={handleClick}
    >
      {loading ? <span className="p-button__spinner" aria-hidden="true" /> : icon}
      {children}
    </button>
  )
}
