import type { MemoryGraphEdge, MemoryGraphNode } from "../../api/types"

export type GraphPoint = { x: number; y: number }

export type GraphNeighbour = { id: string; label: string }

export type GraphLayout = {
  points: ReadonlyMap<string, GraphPoint>
  degree: ReadonlyMap<string, number>
  neighbours: ReadonlyMap<string, readonly GraphNeighbour[]>
}

const CENTER = 50
const RADIUS = 40

export const layoutGraph = (
  nodes: readonly MemoryGraphNode[],
  edges: readonly MemoryGraphEdge[],
): GraphLayout => {
  const labels = new Map(nodes.map((node) => [node.id, node.label]))
  const points = new Map<string, GraphPoint>()
  const degree = new Map<string, number>()
  const neighbours = new Map<string, GraphNeighbour[]>()

  for (const node of nodes) {
    points.set(node.id, { x: CENTER, y: CENTER })
    degree.set(node.id, 0)
    neighbours.set(node.id, [])
  }

  for (const edge of edges) {
    if (!points.has(edge.from) || !points.has(edge.to)) continue
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
    neighbours.get(edge.from)?.push({ id: edge.to, label: labels.get(edge.to) ?? edge.to })
    neighbours.get(edge.to)?.push({ id: edge.from, label: labels.get(edge.from) ?? edge.from })
  }

  nodes.forEach((node, index) => {
    const linked = degree.get(node.id) ?? 0
    if (linked === 0) return
    const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2
    const localRadius = RADIUS * (0.55 + Math.min(linked, 6) / 12)
    points.set(node.id, {
      x: CENTER + Math.cos(angle) * localRadius,
      y: CENTER + Math.sin(angle) * localRadius,
    })
  })

  return { points, degree, neighbours }
}
