import type { ReactNode } from "react"

export type CardProps = {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  tint?: "live" | "warning" | "memory"
  className?: string
}

export const Card = ({ title, children, footer, tint, className }: CardProps) => {
  const classes = ["p-card", tint ? `p-card--${tint}` : undefined, className]
    .filter(Boolean)
    .join(" ")

  return (
    <article className={classes}>
      <h3 className="p-card__title">{title}</h3>
      <div className="p-card__body">{children}</div>
      {footer ? <footer className="p-card__footer">{footer}</footer> : null}
    </article>
  )
}
