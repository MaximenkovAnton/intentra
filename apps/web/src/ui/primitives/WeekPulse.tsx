import { useId, useState } from "react"

export type WeekPulseDay = {
  label: string
  value: number
  max: number
  valueText: string
}

export type WeekPulseProps = {
  days: WeekPulseDay[]
  totalLabel: string
  toggleLabel: string
  tableCaption: string
  className?: string
}

export const WeekPulse = ({
  days,
  totalLabel,
  toggleLabel,
  tableCaption,
  className,
}: WeekPulseProps) => {
  const [expanded, setExpanded] = useState(false)
  const tableId = useId()

  return (
    <div className={["p-weekpulse", className].filter(Boolean).join(" ")}>
      <div className="p-weekpulse__bars" role="img" aria-label={totalLabel}>
        {days.map((day) => {
          const ratio = day.max > 0 ? day.value / day.max : 0
          const percent = Math.min(100, Math.max(0, ratio * 100))
          return (
            <div key={day.label} className="p-weekpulse__bar" style={{ height: `${percent}%` }}>
              <span className="p-visually-hidden">{`${day.label}: ${day.valueText}`}</span>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        className="p-weekpulse__toggle"
        aria-expanded={expanded}
        aria-controls={tableId}
        onClick={() => setExpanded((current) => !current)}
      >
        {toggleLabel}
      </button>
      <table
        id={tableId}
        className={["p-weekpulse__table", expanded ? undefined : "p-visually-hidden"]
          .filter(Boolean)
          .join(" ")}
      >
        <caption>{tableCaption}</caption>
        <tbody>
          {days.map((day) => (
            <tr key={day.label}>
              <th scope="row">{day.label}</th>
              <td>{day.valueText}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
