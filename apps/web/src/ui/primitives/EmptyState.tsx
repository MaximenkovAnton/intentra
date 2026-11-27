import type { ReactNode } from "react"

export type EmptyStateProps = {
  title: ReactNode
  description: ReactNode
  action?: ReactNode
  className?: string
}

export const EmptyState = ({ title, description, action, className }: EmptyStateProps) => {
  const classes = ["p-empty", className].filter(Boolean).join(" ")

  return (
    <div className={classes}>
      <h3 className="p-empty__title">{title}</h3>
      <p className="p-empty__text">{description}</p>
      {action ? <div className="p-empty__action">{action}</div> : null}
    </div>
  )
}
