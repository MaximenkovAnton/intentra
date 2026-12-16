import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { KeyboardEvent } from "react"
import type { MemoryGraphEdge, MemoryGraphNode } from "../../api/types"
import { Badge } from "../../ui/primitives"
import { claimTone } from "../../ui/status"
import { layoutGraph } from "./graphLayout"
import { memoryKindKey } from "./memoryKind"

const CAP = 500

export type MemoryGraphProps = {
  nodes: readonly MemoryGraphNode[]
  edges: readonly MemoryGraphEdge[]
}

export const MemoryGraph = ({ nodes, edges }: MemoryGraphProps) => {
  const { t } = useTranslation()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const layout = layoutGraph(nodes, edges)
  const selected = nodes.find((node) => node.id === selectedId) ?? null
  const select = (id: string): void => setSelectedId(id)

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string): void => {
    if (event.key !== "Enter") return
    event.preventDefault()
    select(id)
  }

  return (
    <div className="p-memory-graph">
      {nodes.length >= CAP ? (
        <p className="p-memory__cap">{t("memory.graph.cap", { count: nodes.length })}</p>
      ) : null}
      <svg className="p-memory-graph__canvas" viewBox="0 0 100 100" aria-hidden="true">
        {edges.map((edge) => {
          const from = layout.points.get(edge.from)
          const to = layout.points.get(edge.to)
          if (from === undefined || to === undefined) return null
          return (
            <line
              key={`${edge.from}-${edge.to}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              className="p-memory-graph__edge"
            />
          )
        })}
        {nodes.map((node) => {
          const point = layout.points.get(node.id)
          if (point === undefined) return null
          return (
            <circle
              key={node.id}
              cx={point.x}
              cy={point.y}
              r={1.2}
              className={
                node.id === selectedId
                  ? "p-memory-graph__dot p-memory-graph__dot--active"
                  : "p-memory-graph__dot"
              }
            />
          )
        })}
      </svg>
      <ul className="p-memory-graph__nodes">
        {nodes.map((node) => (
          <li key={node.id}>
            <button
              type="button"
              className="p-memory-graph__node"
              aria-pressed={node.id === selectedId}
              onClick={() => select(node.id)}
              onKeyDown={(event) => onKeyDown(event, node.id)}
            >
              {node.label}
            </button>
          </li>
        ))}
      </ul>
      {selected === null ? null : (
        <dl className="p-memory-graph__detail">
          <dt>{t("memory.graph.type")}</dt>
          <dd>
            <span className="p-badge p-badge--memory">
              {t(memoryKindKey(selected.kind))}
            </span>
          </dd>
          <dt>{t("memory.graph.degree")}</dt>
          <dd>{layout.degree.get(selected.id) ?? 0}</dd>
          <dt>{t("memory.graph.neighbours")}</dt>
          <dd>
            {(layout.neighbours.get(selected.id) ?? []).length === 0
              ? t("memory.graph.noNeighbours")
              : (layout.neighbours.get(selected.id) ?? []).map((neighbour) => neighbour.label).join(", ")}
          </dd>
          {selected.kind !== "claim" || selected.meta?.status === undefined ? null : (
            <>
              <dt>{t("memory.status")}</dt>
              <dd>
                <Badge tone={claimTone(selected.meta.status)}>
                  {t(`memory.statuses.${selected.meta.status}`, {
                    defaultValue: selected.meta.status,
                  })}
                </Badge>
              </dd>
            </>
          )}
          {selected.meta?.path === undefined ? null : (
            <>
              <dt>{t("memory.graph.source")}</dt>
              <dd>{selected.meta.path}</dd>
            </>
          )}
        </dl>
      )}
    </div>
  )
}
