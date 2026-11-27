import { describe, expect, it } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import {
  alphaContextProject,
  betaContextProject,
  intentSummary,
  meContext,
  member,
  project,
  runnerList,
  runnerSummaryList,
  today,
  user,
} from "../test/fixtures"
import { renderApp } from "../test/render"

const appRoutes = {
  "GET /api/auth/me": () => jsonResponse(user),
  "GET /api/me/context": () =>
    jsonResponse({
      ...meContext,
      projects: [alphaContextProject, betaContextProject],
    }),
  "GET /api/today": () => jsonResponse(today),
  "GET /api/intents": () => jsonResponse({ items: [intentSummary], nextCursor: null }),
  "GET /api/projects/alpha": () => jsonResponse(project),
  "GET /api/projects/alpha/members": () =>
    jsonResponse({ items: [member("owner")], nextCursor: null }),
  "GET /api/runners": () => jsonResponse(runnerList),
  "GET /api/projects/alpha/runners": () => jsonResponse(runnerSummaryList),
  "GET /api/search": () =>
    jsonResponse({
      query: "alp",
      projects: [],
      intents: [],
      runners: [],
      memory: [],
      total: 0,
    }),
}

const accessibleName = (element: Element): string => {
  const ariaLabel = element.getAttribute("aria-label")
  if (ariaLabel !== null && ariaLabel.trim() !== "") return ariaLabel.trim()
  const labelledBy = element.getAttribute("aria-labelledby")
  if (labelledBy !== null) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim()
    if (text !== "") return text
  }
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    if (element.labels !== null && element.labels.length > 0) return "label"
    return (element.getAttribute("placeholder") ?? element.getAttribute("title") ?? "").trim()
  }
  const text = (element.textContent ?? "").trim()
  if (text !== "") return text
  return (element.getAttribute("title") ?? "").trim()
}

const routes = [
  { path: "/today", heading: "Сегодня" },
  { path: "/intents", heading: "Интенты" },
  { path: "/intents?project=alpha", heading: "Интенты" },
  { path: "/projects", heading: "Проекты" },
  { path: "/projects/alpha", heading: "Alpha" },
  { path: "/projects/alpha/members", heading: "Alpha" },
  { path: "/projects/alpha/settings", heading: "Alpha" },
  { path: "/projects/alpha/runners", heading: "Alpha" },
  { path: "/runners", heading: "Runner’ы" },
] as const

describe("owned surfaces", () => {
  it("renders one h1 and named controls on every owned surface", async () => {
    await i18n.changeLanguage("ru")

    for (const route of routes) {
      installApiMock(appRoutes)
      const view = renderApp(route.path)
      await screen.findByRole("heading", { name: route.heading, level: 1 })
      await waitFor(() => {
        expect(document.querySelectorAll("h1")).toHaveLength(1)
        expect(document.getElementById("main-content")?.tagName).toBe("MAIN")
      })

      const controls = [
        ...document.querySelectorAll("button, a[href], input, select, textarea"),
      ].filter((element) => element.getAttribute("aria-hidden") !== "true")
      for (const control of controls) {
        expect(accessibleName(control), `${route.path}: unnamed ${control.tagName}`).not.toBe("")
      }
      view.unmount()
    }
  })
})
