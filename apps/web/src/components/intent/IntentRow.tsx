import type { ReactNode } from "react"
import { ChevronRightIcon } from "../../ui/icons"
import { ProgressDots } from "../../ui/primitives/ProgressDots"
import type { ProgressDotState } from "../../ui/primitives/ProgressDots"

type IntentRowBaseProps = {
  title: string
  states: readonly ProgressDotState[]
  dotsLabel: string
  time?: string
  timeTitle?: string
  toggleLabel?: string
  depth?: number
  expanded?: boolean
  onToggle?: () => void
  legend?: string
  legendRegress?: string
  legendTrigger?: string
  closeLabel?: string
}

export type IntentRowProps = IntentRowBaseProps &
  (
    | { href: string; titleLink?: never }
    | { titleLink: ReactNode; href?: never }
  )

export const IntentRow = (props: IntentRowProps) => {
  const {
    title,
    states,
    dotsLabel,
    time,
    timeTitle,
    toggleLabel,
    depth = 0,
    expanded = true,
    onToggle,
    legend,
    legendRegress,
    legendTrigger,
    closeLabel,
  } = props
  const classes = [
    "p-intent-row",
    expanded ? undefined : "p-intent-row--collapsed",
    onToggle === undefined ? "p-intent-row--no-toggle" : undefined,
    time === undefined ? "p-intent-row--no-time" : undefined,
  ]
    .filter(Boolean)
    .join(" ")
  return (
    <article className={classes} data-depth={depth}>
      {props.href === undefined ? (
        props.titleLink
      ) : (
        <a className="p-intent-row__title" href={props.href}>
          {title}
        </a>
      )}
      <span className="p-intent-row__dots">
        <ProgressDots
          states={states}
          label={dotsLabel}
          legend={legend}
          legendRegress={legendRegress}
          legendTrigger={legendTrigger}
          closeLabel={closeLabel}
        />
      </span>
      {time === undefined ? null : (
        <time className="p-intent-row__time" title={timeTitle}>
          {time}
        </time>
      )}
      {onToggle === undefined || toggleLabel === undefined ? null : (
        <button
          type="button"
          className={["p-intent-row__toggle", expanded ? undefined : "p-intent-row__toggle--collapsed"]
            .filter(Boolean)
            .join(" ")}
          aria-expanded={expanded}
          aria-label={toggleLabel}
          onClick={onToggle}
        >
          <ChevronRightIcon />
        </button>
      )}
    </article>
  )
}
