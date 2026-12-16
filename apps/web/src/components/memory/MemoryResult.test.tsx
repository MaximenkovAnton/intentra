import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { MemoryResult } from "./MemoryResult"
import type { MemoryHit } from "../../api/types"
import { i18n } from "../../i18n"
import { formatDateTime } from "../../i18n/format"

const hit = (over: Partial<MemoryHit>): MemoryHit => ({
  id: "hit-1",
  kind: "claim",
  text: "The runbook names bubblewrap as a runner prerequisite",
  score: 0.9,
  ...over,
})

describe("MemoryResult", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("renders kind, date, source and freshness", () => {
    const { container } = render(
      <ul>
        <MemoryResult
          hit={hit({
            meta: {
              status: "stale",
              createdAt: "2026-11-26T10:00:00.000Z",
              path: "apps/api/src/memory/search.ts",
            },
          })}
        />
      </ul>,
    )

    expect(screen.getByText("The runbook names bubblewrap as a runner prerequisite")).toBeInTheDocument()
    expect(screen.getByText("Факт")).toBeInTheDocument()
    expect(screen.getByText("Устарело")).toBeInTheDocument()
    expect(screen.getByText("apps/api/src/memory/search.ts")).toBeInTheDocument()
    expect(screen.getByText("Почему так")).toBeInTheDocument()
    const time = container.querySelector("time")
    expect(time).not.toBeNull()
    expect(time?.getAttribute("dateTime")).toBe("2026-11-26T10:00:00.000Z")
    expect(time?.textContent).toBe(formatDateTime("2026-11-26T10:00:00.000Z", i18n.language))
  })

  it("renders the contract fact and rule labels", () => {
    render(
      <ul>
        <MemoryResult
          hit={hit({ id: "fact", kind: "fact", text: "A fact", meta: { status: "fresh" } })}
        />
        <MemoryResult hit={hit({ id: "rule", kind: "rule", text: "A rule" })} />
      </ul>,
    )

    expect(screen.getByText("Факт")).toBeInTheDocument()
    expect(screen.getByText("Свежо")).toBeInTheDocument()
    expect(screen.getByText("Правило")).toBeInTheDocument()
  })

  it("renders no date without meta.createdAt and never Invalid Date", () => {
    const { container } = render(
      <ul>
        <MemoryResult hit={hit({ meta: { status: "fresh" } })} />
      </ul>,
    )

    expect(container.querySelector("time")).toBeNull()
    expect(container.textContent).not.toContain("Invalid Date")
  })

  it("does not render a decision status as freshness", () => {
    render(
      <ul>
        <MemoryResult hit={hit({ kind: "decision", meta: { status: "accepted" } })} />
      </ul>,
    )

    expect(screen.getByText("Решение")).toBeInTheDocument()
    expect(screen.queryByText("accepted")).toBeNull()
    expect(screen.queryByText("Принято")).toBeNull()
  })

  it("falls back to a human label for an unknown kind", () => {
    render(
      <ul>
        <MemoryResult hit={hit({ kind: "mystery" })} />
      </ul>,
    )

    expect(screen.getByText("Другое")).toBeInTheDocument()
    expect(screen.queryByText("mystery")).toBeNull()
  })
})
