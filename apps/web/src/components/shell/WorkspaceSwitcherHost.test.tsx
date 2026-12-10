import { QueryClientProvider } from "@tanstack/react-query"
import type { MeContext } from "@intentra/contracts"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { readModelKeys } from "../../api/readModels"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { designWorkspace, meContext } from "../../test/fixtures"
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
    render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceSwitcherHost />
      </QueryClientProvider>,
    )

    const trigger = await screen.findByRole("button", { name: /Платформа/ })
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
})
