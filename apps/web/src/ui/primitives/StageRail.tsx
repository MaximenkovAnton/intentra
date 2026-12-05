import type { CSSProperties, ReactNode } from "react"

export type RailState = "done" | "current" | "queued"

export type StageRailItem = {
  kind: string
  label: string
  state: RailState
}

export type StageRailProps = {
  items: readonly StageRailItem[]
  valueText: string
  progressLabel: string
  variant?: "full" | "compact"
  className?: string
  nodeLink?: (item: StageRailItem) => ReactNode
}

const nodeClass = (state: RailState): string =>
  [
    "p-stagerail__node",
    state === "done" ? "p-stagerail__node--done" : undefined,
    state === "current" ? "p-stagerail__node--current" : undefined,
  ]
    .filter(Boolean)
    .join(" ")

export const StageRail = ({
  items,
  valueText,
  progressLabel,
  variant = "full",
  className,
  nodeLink,
}: StageRailProps) => {
  const currentIndex = items.findIndex((item) => item.state === "current")
  const lastDoneIndex = items.reduce(
    (last, item, index) => (item.state === "done" ? index : last),
    -1,
  )
  const activeIndex = currentIndex >= 0 ? currentIndex : lastDoneIndex
  const position = Math.max(activeIndex, 0) + 1
  const listClasses = [
    "p-stagerail",
    variant === "compact" ? "p-stagerail--compact" : undefined,
  ]
    .filter(Boolean)
    .join(" ")
  const shellStyle = {
    "--stagerail-progress": position,
    "--stagerail-count": items.length,
  } as CSSProperties

  return (
    <div
      className={["p-stagerail-shell", className].filter(Boolean).join(" ")}
      style={shellStyle}
    >
      <ol className={listClasses}>
        {items.map((item, index) => (
          <li
            key={`${item.kind}-${index}`}
            className={nodeClass(item.state)}
            aria-current={item.state === "current" ? "step" : undefined}
          >
            <span className="p-stagerail__label">
              {nodeLink === undefined ? item.label : nodeLink(item)}
            </span>
          </li>
        ))}
      </ol>
      <div
        role="progressbar"
        aria-label={progressLabel}
        aria-valuemin={1}
        aria-valuemax={items.length}
        aria-valuenow={position}
        aria-valuetext={valueText}
        className="p-stagerail__progress"
      />
    </div>
  )
}
