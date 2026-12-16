import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { member, project, user } from "../test/fixtures"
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

const studyOverview = {
  run: {
    intentId: null,
    intentStatus: null,
    state: "none",
    stage: null,
    reason: null,
    updatedAt: null,
  },
  sources: { mode: "empty", paths: [] },
  runnerOnline: false,
  canRefresh: false,
  refreshBlockedBy: ["no_runner", "no_source"],
}

const routes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/projects": () => jsonResponse({ items: [], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("editor")], nextCursor: null }),
  "GET /api/projects/alpha/memory/bundle": () => jsonResponse({ claims: [claim], decisions: [] }),
  "GET /api/projects/alpha/memory/sources": () => jsonResponse({ mode: "empty", paths: [] }),
  "GET /api/projects/alpha/study": () => jsonResponse(studyOverview),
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
    expect(screen.getByRole("heading", { name: "Alpha", level: 1 })).toBeInTheDocument()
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

  it("saves a narrowed source set across a reload and defaults an older project to the whole repository", async () => {
    const userInteraction = userEvent.setup()
    type Sources = { mode: "whole" | "paths" | "empty"; paths: string[] }
    let saved: Sources = { mode: "whole", paths: [] }
    installApiMock({
      ...routes,
      "GET /api/projects/alpha": () =>
        jsonResponse({ ...project, repoUrl: "https://example.com/acme/alpha.git" }),
      "GET /api/projects/alpha/memory/sources": () => jsonResponse(saved),
      "PUT /api/projects/alpha/memory/sources": async (request) => {
        const body = (await request.json()) as { paths: string[] | null }
        saved =
          body.paths === null
            ? { mode: "whole", paths: [] }
            : { mode: body.paths.length === 0 ? "empty" : "paths", paths: body.paths }
        return jsonResponse(saved)
      },
    })

    const first = renderApp("/projects/alpha/memory")
    expect(await screen.findByText("Весь репозиторий")).toBeInTheDocument()

    await userInteraction.type(screen.getByLabelText("Путь в репозитории"), "docs")
    await userInteraction.click(screen.getByRole("button", { name: "Добавить" }))
    expect(screen.getByText("docs")).toBeInTheDocument()
    await userInteraction.click(screen.getByRole("button", { name: "Сохранить источники" }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Сохранить источники" })).toBeDisabled(),
    )
    first.unmount()

    renderApp("/projects/alpha/memory")
    expect(await screen.findByText("docs")).toBeInTheDocument()
    expect(screen.getByText("Выбранные пути: 1")).toBeInTheDocument()
  })
})
