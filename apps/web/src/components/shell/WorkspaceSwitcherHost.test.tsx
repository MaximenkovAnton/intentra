import type { MeContext } from "@intentra/contracts"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { readModelKeys } from "../../api/readModels"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { designWorkspace, meContext } from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { createTestQueryClient } from "../../test/render"
import { WorkspaceSwitcherHost } from "./WorkspaceSwitcherHost"

describe("WorkspaceSwitcherHost", () => {
  it("persists the selected workspace and replaces the cached context", async () => {
    await i18n.changeLanguage("ru")
    const queryClient = createTestQueryClient()
    let sent: unknown
    const fetchMock = installApiMock({
      "GET /api/me/context": () => jsonResponse(meContext),
      "PATCH /api/me/context": async (request) => {
        sent = await request.json()
        return jsonResponse({ ...meContext, activeWorkspace: designWorkspace })
      },
    })
    const user = userEvent.setup()
    await renderMiniRouter(
      "/work",
      () => <WorkspaceSwitcherHost />,
      SHELL_ROUTES,
      queryClient,
    )

    const trigger = await screen.findByRole("button", { name: /Платформа/ })
    const triggerLabel = trigger.getAttribute("aria-label") ?? ""
    expect(triggerLabel).toContain("Платформа")
    expect(triggerLabel).toContain("platform")
    expect(triggerLabel).toContain("Владелец")
    expect(triggerLabel).toContain("2 проекта")
    expect(trigger).not.toHaveAttribute("title")
    await user.click(trigger)
    await user.click(await screen.findByRole("option", { name: /Дизайн-система/ }))

    const patch = fetchMock.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "PATCH")
    expect(patch).toBeDefined()
    expect(new URL(patch?.url ?? "").pathname).toBe("/api/me/context")
    expect(sent).toEqual({ workspaceKey: "design" })

    await waitFor(() => {
      expect(
        queryClient.getQueryData<MeContext>(readModelKeys.meContext)?.activeWorkspace?.key,
      ).toBe("design")
    })
    const selected = screen.getByRole("button", { name: /Дизайн-система/ })
    expect(selected).toHaveTextContent("Дизайн-система")
    await waitFor(() => {
      expect(selected).toHaveFocus()
    })
  })

  it("adds the full label as a native title only for the rail placement", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({ "GET /api/me/context": () => jsonResponse(meContext) })
    await renderMiniRouter(
      "/work",
      () => <WorkspaceSwitcherHost showTriggerTitle />,
      SHELL_ROUTES,
      createTestQueryClient(),
    )
    const trigger = await screen.findByRole("button", { name: /Платформа/ })
    const label = trigger.getAttribute("aria-label") ?? ""
    expect(trigger).toHaveAttribute("title", label)
    expect(label).toContain("Платформа")
    expect(label).toContain("platform")
    expect(label).toContain("Владелец")
    expect(label).toContain("2 проекта")
  })
})
