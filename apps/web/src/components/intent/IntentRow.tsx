import type { ReactNode } from "react"
import { ChevronRightIcon } from "../../ui/icons"
import { ProgressDots } from "../../ui/primitives/ProgressDots"
import type { ProgressDotState } from "../../ui/primitives/ProgressDots"

export type IntentRowProps = {
  title: string
  href?: string
  link?: ReactNode
  titleLink?: ReactNode
  states?: readonly ProgressDotState[]
  dotsLabel?: string
  time?: string
  timeTitle?: string
  toggleLabel?: string
  actions?: ReactNode
  depth?: number
  expanded?: boolean
  onToggle?: () => void
  subtitle?: ReactNode
  children?: ReactNode
  hasChildren?: boolean
  legend?: string
  legendRegress?: string
  legendTrigger?: string
  closeLabel?: string
}

export const IntentRow = ({
  title,
  href,
  link,
  titleLink,
  states,
  dotsLabel,
  time,
  timeTitle,
  toggleLabel,
  actions,
  depth = 0,
  expanded = true,
  onToggle,
  subtitle,
  children,
  hasChildren = true,
  legend,
  legendRegress,
  legendTrigger,
  closeLabel,
}: IntentRowProps) => {
  const showToggle = hasChildren && onToggle !== undefined && toggleLabel !== undefined
  const classes = [
    "p-intent-row",
    expanded ? undefined : "p-intent-row--collapsed",
    showToggle ? undefined : "p-intent-row--no-toggle",
    time === undefined ? "p-intent-row--no-time" : undefined,
  ]
    .filter(Boolean)
    .join(" ")

  const titleNode =
    link ??
    titleLink ??
    (href === undefined ? (
      <span className="p-intent-row__title">{title}</span>
    ) : (
      <a className="p-intent-row__title" href={href}>
        {title}
      </a>
    ))

  return (
    <>
      <article className={classes} data-depth={depth}>
        <span className="p-intent-row__main">
          <span className="p-intent-row__text">
            {titleNode}
            {subtitle === undefined ? null : (
              <span className="p-intent-row__subtitle">{subtitle}</span>
            )}
          </span>
          {actions === undefined ? null : (
            <span className="p-intent-row__actions">{actions}</span>
          )}
        </span>
        {states === undefined ? null : (
          <span className="p-intent-row__dots">
            <ProgressDots
              states={states}
              label={dotsLabel ?? title}
              legend={legend}
              legendRegress={legendRegress}
              legendTrigger={legendTrigger}
              closeLabel={closeLabel}
            />
          </span>
        )}
        {time === undefined ? null : (
          <time className="p-intent-row__time" title={timeTitle}>
            {time}
          </time>
        )}
        {showToggle ? (
          <button
            type="button"
            className={[
              "p-intent-row__toggle",
              expanded ? undefined : "p-intent-row__toggle--collapsed",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-expanded={expanded}
            aria-label={toggleLabel}
            onClick={onToggle}
          >
            <ChevronRightIcon />
          </button>
        ) : null}
      </article>
      {children === undefined ? null : (
        <div className="p-intent-row__children" data-depth={depth + 1}>
          {children}
        </div>
      )}
    </>
  )
}
