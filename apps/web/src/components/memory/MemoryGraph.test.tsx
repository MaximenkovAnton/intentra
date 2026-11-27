import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { MemoryGraph } from "./MemoryGraph"
import type { MemoryGraphEdge, MemoryGraphNode } from "../../api/types"
import { i18n } from "../../i18n"

const nodes: MemoryGraphNode[] = [
  {
    id: "node-claim",
    kind: "claim",
    label: "The embedding cache returns a hit",
    meta: { status: "fresh", path: "apps/api/src/memory/search.ts" },
  },
  { id: "node-decision", kind: "decision", label: "Which store?", meta: { status: "accepted" } },
  { id: "node-intent", kind: "intent", label: "Store the runbook" },
]

const edges: MemoryGraphEdge[] = [
  { from: "node-claim", to: "node-intent", kind: "about" },
  { from: "node-decision", to: "node-intent", kind: "about" },
]

describe("MemoryGraph", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("focuses a node and exposes a list view", () => {
    const { container } = render(<MemoryGraph nodes={nodes} edges={edges} />)

    const svg = container.querySelector("svg")
    expect(svg?.getAttribute("aria-hidden")).toBe("true")

    const buttons = screen.getAllByRole("button")
    expect(buttons).toHaveLength(3)
    fireEvent.click(buttons[0]!)
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("Свежо")).toBeInTheDocument()
    expect(screen.getByText("apps/api/src/memory/search.ts")).toBeInTheDocument()

    const detail = screen.getByText("Связей").closest("dl")
    expect(detail?.textContent).toContain("1")
    expect(detail?.textContent).toContain("Store the runbook")

    fireEvent.keyDown(buttons[1]!, { key: "Enter" })
    expect(buttons[1]).toHaveAttribute("aria-pressed", "true")
    expect(buttons[0]).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByText("Связей").closest("dl")?.textContent).toContain("decision")
    expect(screen.queryByText("accepted")).toBeNull()
    expect(screen.queryByText("Принято")).toBeNull()
    expect(screen.queryByText("Свежо")).toBeNull()

    expect(screen.getByText("Тип")).toBeInTheDocument()
    expect(screen.getByText("Связей")).toBeInTheDocument()
    expect(screen.getByText("Соседи")).toBeInTheDocument()
  })

  it("states the snapshot cap at 500 nodes and stays silent below it", () => {
    const many: MemoryGraphNode[] = Array.from({ length: 500 }, (_, index) => ({
      id: `node-${index}`,
      kind: "claim",
      label: `Claim ${index}`,
    }))
    const { unmount } = render(<MemoryGraph nodes={many} edges={[]} />)
    expect(screen.getByText("Показано 500 узлов — предел снимка")).toBeInTheDocument()
    unmount()

    render(<MemoryGraph nodes={nodes} edges={edges} />)
    expect(screen.queryByText("Показано 500 узлов — предел снимка")).toBeNull()
  })
})
