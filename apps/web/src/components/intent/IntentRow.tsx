import { ChevronRightIcon } from "../../ui/icons"
import { ProgressDots } from "../../ui/primitives/ProgressDots"
import type { ProgressDotState } from "../../ui/primitives/ProgressDots"

export type IntentRowProps = {
  title: string
  href: string
  states: readonly ProgressDotState[]
  dotsLabel: string
  time: string
  timeTitle: string
  toggleLabel: string
  depth?: number
  expanded?: boolean
  onToggle?: () => void
  legend?: string
  legendRegress?: string
  legendTrigger?: string
  closeLabel?: string
}

export const IntentRow = ({
  title,
  href,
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
}: IntentRowProps) => (
  <article
    className={["p-intent-row", expanded ? undefined : "p-intent-row--collapsed"]
      .filter(Boolean)
      .join(" ")}
    data-depth={depth}
  >
    <a className="p-intent-row__title" href={href}>
      {title}
    </a>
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
    <time className="p-intent-row__time" title={timeTitle}>
      {time}
    </time>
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
  </article>
)
