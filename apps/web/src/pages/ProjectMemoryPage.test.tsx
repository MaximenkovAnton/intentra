import { screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { intentId, meContext, member, project, user } from "../test/fixtures"
import { renderApp } from "../test/render"

const claim = {
  id: "claim-1",
  projectId: project.id,
  intentId: null,
  key: "runner-prerequisite",
  statement: "The runbook names bubblewrap as a runner prerequisite",
  probe: { type: "test", spec: "test/memory-read.test.ts" },
  expected: "the probe passes",
  status: "stale",
  codeRef: { path: "apps/api/src/memory/search.ts", symbol: "search", blobSha: "sha-fresh" },
  verifiedBy: "runner-1",
  verifiedAt: "2026-11-26T10:00:00.000Z",
  commit: "commit-a",
  blobSha: "sha-fresh",
  createdAt: "2026-11-26T10:00:00.000Z",
  updatedAt: "2026-11-26T10:00:00.000Z",
}

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () => jsonResponse(meContext),
  "GET /api/projects": () =>
    jsonResponse({
      items: [
        {
          ...project,
          workspaceId: "00000000-0000-4000-8000-000000000010",
          workspaceKey: "platform",
        },
      ],
      nextCursor: null,
    }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("editor")], nextCursor: null }),
  "GET /api/projects/alpha/memory/bundle": () => jsonResponse({ claims: [claim], decisions: [] }),
  "GET /api/projects/alpha/memory/graph": () =>
    jsonResponse({ nodes: [], edges: [], updatedAt: "2026-11-26T10:00:00.000Z" }),
  "GET /api/memory/health": () =>
    jsonResponse({
      degraded: false,
      services: [
        { service: "falkordb", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
        { service: "qdrant", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
        { service: "ollama", ok: true, since: "2026-11-26T10:00:00.000Z", error: null },
      ],
    }),
}

describe("ProjectMemoryPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("shows the project claims with their freshness and source", async () => {
    installApiMock(routes)
    renderApp("/projects/alpha/memory")

    expect(
      await screen.findByText("The runbook names bubblewrap as a runner prerequisite"),
    ).toBeInTheDocument()
    expect(screen.getAllByText("Устарело").length).toBeGreaterThan(0)
    expect(screen.getByText("apps/api/src/memory/search.ts")).toBeInTheDocument()
    expect(screen.getByText("Почему так")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Память", level: 1 })).toBeInTheDocument()
    const crumbs = screen.getByRole("navigation", { name: "Навигационная цепочка" })
    expect(within(crumbs).getByRole("link", { name: "Память" })).toHaveAttribute(
      "href",
      "/memory",
    )
    expect(within(crumbs).getByText("Alpha")).toBeInTheDocument()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(1)
  })

  it("owns the graph section title once", async () => {
    installApiMock(routes)
    renderApp("/projects/alpha/memory")

    await screen.findByRole("heading", { name: "Граф связей" })
    await waitFor(() => expect(document.querySelector(".p-memory-graph")).not.toBeNull())
    expect(screen.getAllByRole("heading", { name: "Граф связей" })).toHaveLength(1)
    expect(screen.getByRole("region", { name: "Граф связей" })).toBeInTheDocument()
  })

  it("shows the claim date, the source link and the freshness legend", async () => {
    installApiMock({
      ...routes,
      "GET /api/projects/alpha/memory/bundle": () =>
        jsonResponse({
          claims: [{ ...claim, intentId }],
          decisions: [],
        }),
    })
    renderApp("/projects/alpha/memory")

    expect(await screen.findByRole("heading", { name: "Утверждения" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Свежесть" })).toBeInTheDocument()
    expect(
      await screen.findByRole("link", { name: "apps/api/src/memory/search.ts" }),
    ).toHaveAttribute("href", `/intents/${intentId}`)
    expect(
      document.querySelector('time[datetime="2026-11-26T10:00:00.000Z"]'),
    ).not.toBeNull()
  })
})
