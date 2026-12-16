import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../../i18n"
import { useUnsavedWork } from "../../pwa/unsavedWork"
import { createWaitingUpdateManager } from "../../test/pwaUpdate"
import { TestProviders } from "../../test/render"
import { Dialog } from "../../ui/primitives"
import { PwaUpdateToast } from "./PwaUpdateToast"

const DirtyForm = () => {
  useUnsavedWork(true)
  return null
}

const BLOCKED_MESSAGE =
  "Есть несохранённые изменения. Сохраните их или закройте окно, затем обновите."

afterEach(() => {
  window.sessionStorage.clear()
  vi.restoreAllMocks()
})

describe("PwaUpdateToast", () => {
  it("defers the update while a modal or unsaved form is open and keeps the settings entry", async () => {
    await i18n.changeLanguage("ru")
    const { manager, postMessage } = createWaitingUpdateManager()
    const user = userEvent.setup()
    render(
      <TestProviders>
        <DirtyForm />
        <PwaUpdateToast manager={manager} />
      </TestProviders>,
    )

    await user.click(await screen.findByRole("button", { name: "Обновить" }))

    expect(await screen.findByText(BLOCKED_MESSAGE)).toBeInTheDocument()
    expect(postMessage).not.toHaveBeenCalled()
    expect(manager.getState()).toEqual({ status: "deferred", dismissed: false })
    expect(window.sessionStorage.getItem("intentra.pwa.update-reload")).toBeNull()

    await user.click(screen.getByRole("button", { name: "Закрыть" }))
    await waitFor(() => {
      expect(manager.getState()).toEqual({ status: "deferred", dismissed: true })
    })
  })

  it("defers the update while a dialog layer is open", async () => {
    await i18n.changeLanguage("ru")
    const { manager, postMessage } = createWaitingUpdateManager()
    const user = userEvent.setup()
    render(
      <TestProviders>
        <Dialog
          open
          onOpenChange={() => undefined}
          title="Настройки проекта"
          closeLabel="Закрыть"
        >
          <PwaUpdateToast manager={manager} />
        </Dialog>
      </TestProviders>,
    )

    await user.click(await screen.findByRole("button", { name: "Обновить" }))

    expect(await screen.findByText(BLOCKED_MESSAGE)).toBeInTheDocument()
    expect(postMessage).not.toHaveBeenCalled()
    expect(manager.getState()).toEqual({ status: "deferred", dismissed: false })
  })

  it("does not arm the auto-dismiss timer for the deferred toast", async () => {
    await i18n.changeLanguage("ru")
    const { manager, postMessage } = createWaitingUpdateManager()
    const user = userEvent.setup()
    const timeouts = vi.spyOn(window, "setTimeout")
    render(
      <TestProviders>
        <DirtyForm />
        <PwaUpdateToast manager={manager} />
      </TestProviders>,
    )

    await user.click(await screen.findByRole("button", { name: "Обновить" }))
    expect(await screen.findByText(BLOCKED_MESSAGE)).toBeInTheDocument()

    const delays = timeouts.mock.calls.map(([, delay]) => delay)
    expect(delays).not.toContain(4000)
    expect(manager.getState()).toEqual({ status: "deferred", dismissed: false })
    expect(postMessage).not.toHaveBeenCalled()
  })

  it("posts SKIP_WAITING when no work is unsaved", async () => {
    await i18n.changeLanguage("ru")
    const { manager, postMessage } = createWaitingUpdateManager()
    const user = userEvent.setup()
    render(<PwaUpdateToast manager={manager} />)

    await user.click(await screen.findByRole("button", { name: "Обновить" }))

    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" })
    expect(manager.getState().status).toBe("updating")
  })
})
