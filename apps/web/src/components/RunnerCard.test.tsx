import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import type { Runner } from "../api/types"
import { runner } from "../test/fixtures"
import { createWaitingUpdateManager } from "../test/pwaUpdate"
import { renderWithProviders } from "../test/render"
import { RunnerCard } from "./RunnerCard"

describe("RunnerCard", () => {
  it("defers the update while the rename field has unsaved input", async () => {
    await i18n.changeLanguage("ru")
    const user = userEvent.setup()
    renderWithProviders(
      <RunnerCard
        runner={{ ...runner, status: "online" } satisfies Runner}
        canManage
        now={Date.now()}
        locale="ru"
        onDetails={vi.fn()}
        onRename={vi.fn()}
        onRotate={vi.fn()}
        onRevoke={vi.fn()}
      />,
    )

    await user.click(screen.getByRole("button", { name: "Переименовать" }))
    await user.type(screen.getByLabelText("Имя"), " renamed")

    const { manager, postMessage } = createWaitingUpdateManager()
    expect(await manager.requestUpdate()).toBe("deferred")
    expect(postMessage).not.toHaveBeenCalled()
  })
})
