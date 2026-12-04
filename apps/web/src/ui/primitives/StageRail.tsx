import type { CSSProperties, ReactNode } from "react"
import type { StageKindValue } from "../../api/types"

export const railNodes = ["intake", "spec", "spec_critic", "plan", "build", "review", "accept"] as const

export type RailNode = (typeof railNodes)[number]

export type StageKind = StageKindValue

export type StageRailProps = {
  labels: Record<RailNode, string>
  current: StageKindValue
  valueText: string
  progressLabel: string
  variant?: "full" | "compact"
  className?: string
  nodeLink?: (node: RailNode) => ReactNode
}

export const railPosition = (current: StageKindValue): number => {
  if (current === "verify") return 6
  if (current === "accept") return 7
  return railNodes.findIndex((node) => node === current) + 1
}

export const StageRail = ({
  labels,
  current,
  valueText,
  progressLabel,
  variant = "full",
  className,
  nodeLink,
}: StageRailProps) => {
  const position = railPosition(current)
  const listClasses = [
    "p-stagerail",
    variant === "compact" ? "p-stagerail--compact" : undefined,
  ]
    .filter(Boolean)
    .join(" ")
  const progressStyle = { "--stagerail-progress": position } as CSSProperties

  return (
    <div
      className={["p-stagerail-shell", className].filter(Boolean).join(" ")}
      style={progressStyle}
    >
      <ol className={listClasses}>
        {railNodes.map((node, index) => {
          const nodePosition = index + 1
          const nodeClasses = [
            "p-stagerail__node",
            nodePosition < position ? "p-stagerail__node--done" : undefined,
            nodePosition === position ? "p-stagerail__node--current" : undefined,
          ]
            .filter(Boolean)
            .join(" ")
          return (
            <li
              key={node}
              className={nodeClasses}
              aria-current={nodePosition === position ? "step" : undefined}
            >
              <span className="p-stagerail__label">
                {nodeLink === undefined ? labels[node] : nodeLink(node)}
              </span>
            </li>
          )
        })}
      </ol>
      <div
        role="progressbar"
        aria-label={progressLabel}
        aria-valuemin={1}
        aria-valuemax={7}
        aria-valuenow={position}
        aria-valuetext={valueText}
        className="p-stagerail__progress"
      />
    </div>
  )
}
