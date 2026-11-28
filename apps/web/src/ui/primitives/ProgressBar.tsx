export type ProgressBarProps = {
  value?: number
  min?: number
  max?: number
  valueText?: string
  label?: string
  indeterminate?: boolean
  className?: string
}

export const ProgressBar = ({
  value = 0,
  min = 0,
  max = 100,
  valueText,
  label,
  indeterminate = false,
  className,
}: ProgressBarProps) => {
  const range = max - min
  const ratio = range > 0 ? (value - min) / range : 0
  const percent = Math.min(100, Math.max(0, ratio * 100))
  const classes = ["p-progress", indeterminate ? "p-progress--indeterminate" : undefined, className]
    .filter(Boolean)
    .join(" ")

  return (
    <div
      role="progressbar"
      className={classes}
      aria-label={label}
      aria-valuemin={indeterminate ? undefined : min}
      aria-valuemax={indeterminate ? undefined : max}
      aria-valuenow={indeterminate ? undefined : value}
      aria-valuetext={indeterminate ? undefined : valueText}
    >
      <div
        className="p-progress__fill"
        style={indeterminate ? undefined : { width: `${percent}%` }}
      />
      {indeterminate ? null : (
        <div className="p-progress__head" style={{ left: `${percent}%` }} aria-hidden="true" />
      )}
    </div>
  )
}
