import { Popover } from "./Popover"

export const progressDotStates = ["done", "live", "queued", "regressed"] as const

export type ProgressDotState = (typeof progressDotStates)[number]

export type ProgressDotsProps = {
  states: readonly ProgressDotState[]
  label: string
  className?: string
  legend?: string
  legendRegress?: string
  legendTrigger?: string
  closeLabel?: string
}

export const ProgressDots = ({
  states,
  label,
  className,
  legend,
  legendRegress,
  legendTrigger,
  closeLabel,
}: ProgressDotsProps) => {
  const dots = (
    <span
      className={["p-dots", className].filter(Boolean).join(" ")}
      role="img"
      aria-label={label}
      title={legend}
    >
      {states.map((state, index) => (
        <span
          key={`${state}-${String(index)}`}
          className={`p-dot p-dot--${state}`}
          data-dot={state}
        />
      ))}
    </span>
  )
  if (
    legend === undefined ||
    legendRegress === undefined ||
    legendTrigger === undefined ||
    closeLabel === undefined
  ) {
    return dots
  }
  return (
    <span className="p-dots-group">
      {dots}
      <Popover
        trigger={<button type="button" className="p-dots__legend-trigger" />}
        label={legendTrigger}
        closeLabel={closeLabel}
        className="p-dots__legend"
      >
        <p className="p-dots__legend-text">{legend}</p>
        <p className="p-dots__legend-regress">{legendRegress}</p>
      </Popover>
    </span>
  )
}
