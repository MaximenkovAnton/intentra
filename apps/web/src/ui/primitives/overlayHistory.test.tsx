import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { OverlayHistoryRoot } from "../../components/shell/OverlayHistoryRoot"
import { ConfirmDialog } from "./ConfirmDialog"
import { Dialog } from "./Dialog"
import { openOverlayCount } from "./overlayHistory"
import { Panel } from "./Panel"
import { Sheet } from "./Sheet"

type NavigationAction = "PUSH" | "REPLACE" | "FORWARD" | "BACK" | "GO"

const createTestRouter = async (component: () => ReactNode, initialPath = "/projects") => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <OverlayHistoryRoot />
        {component()}
      </>
    ),
  })
  const projectsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/projects",
    component: () => null,
  })
  const workRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/work",
    component: () => null,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([projectsRoute, workRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  return router
}

type TestRouter = Awaited<ReturnType<typeof createTestRouter>>

const runBlockers = async (router: TestRouter, action: NavigationAction): Promise<boolean> => {
  const location = router.history.location
  for (const blocker of router.history._getBlockers()) {
    const blocked = await blocker.blockerFn({
      currentLocation: location,
      nextLocation: location,
      action,
    })
    if (blocked) return true
  }
  return false
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("OverlayHistoryRoot", () => {
  it("closes a dialog on Back, blocks the navigation and keeps the URL", async () => {
    const user = userEvent.setup()
    const router = await createTestRouter(() => {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          <Dialog open={open} onOpenChange={setOpen} title="Dialog" closeLabel="Close">
            <p>Dialog body</p>
          </Dialog>
        </>
      )
    }, "/projects")

    const opener = screen.getByRole("button", { name: "Open dialog" })
    await waitFor(() => {
      expect(router.history._getBlockers()).toHaveLength(1)
    })
    expect(await runBlockers(router, "BACK")).toBe(false)
    await user.click(opener)
    await screen.findByRole("dialog", { name: "Dialog" })
    await waitFor(() => {
      expect(openOverlayCount()).toBe(1)
    })
    expect(router.history._getBlockers()[0]?.enableBeforeUnload).toBe(false)

    expect(await runBlockers(router, "BACK")).toBe(true)

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(router.state.location.pathname).toBe("/projects")
    expect(opener).toHaveFocus()
    expect(openOverlayCount()).toBe(0)
  })

  it("closes a sheet on Back and blocks the navigation", async () => {
    const user = userEvent.setup()
    const router = await createTestRouter(() => {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open sheet
          </button>
          <Sheet open={open} onOpenChange={setOpen} title="Sheet" closeLabel="Close">
            <p>Sheet body</p>
          </Sheet>
        </>
      )
    }, "/projects")

    await user.click(screen.getByRole("button", { name: "Open sheet" }))
    await screen.findByRole("dialog", { name: "Sheet" })
    await waitFor(() => {
      expect(openOverlayCount()).toBe(1)
    })

    expect(await runBlockers(router, "BACK")).toBe(true)

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(openOverlayCount()).toBe(0)
    expect(router.state.location.pathname).toBe("/projects")
  })

  it("lets programmatic push and replace navigation proceed", async () => {
    const user = userEvent.setup()
    const router = await createTestRouter(() => {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          <Dialog open={open} onOpenChange={setOpen} title="Dialog" closeLabel="Close">
            <p>Dialog body</p>
          </Dialog>
        </>
      )
    })

    await user.click(screen.getByRole("button", { name: "Open dialog" }))
    await screen.findByRole("dialog", { name: "Dialog" })
    await waitFor(() => {
      expect(openOverlayCount()).toBe(1)
    })

    await act(async () => {
      await router.navigate({ to: "/work" })
    })
    expect(router.state.location.pathname).toBe("/work")
    expect(screen.getByRole("dialog", { name: "Dialog" })).toBeInTheDocument()
    expect(openOverlayCount()).toBe(1)

    await act(async () => {
      await router.navigate({ to: "/projects", replace: true })
    })
    expect(router.state.location.pathname).toBe("/projects")
    expect(screen.getByRole("dialog", { name: "Dialog" })).toBeInTheDocument()
    expect(openOverlayCount()).toBe(1)
  })

  it("closes a nested confirm dialog before the sheet under it on consecutive Back presses", async () => {
    const user = userEvent.setup()
    const router = await createTestRouter(() => {
      const [sheetOpen, setSheetOpen] = useState(false)
      const [confirmOpen, setConfirmOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setSheetOpen(true)}>
            Open sheet
          </button>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title="Sheet" closeLabel="Close">
            <button type="button" onClick={() => setConfirmOpen(true)}>
              Remove
            </button>
            <ConfirmDialog
              open={confirmOpen}
              onOpenChange={setConfirmOpen}
              title="Confirm?"
              closeLabel="Close"
              confirmLabel="Remove"
              cancelLabel="Keep"
              onConfirm={() => setConfirmOpen(false)}
            >
              <p>Confirm body</p>
            </ConfirmDialog>
          </Sheet>
        </>
      )
    }, "/projects")

    const opener = screen.getByRole("button", { name: "Open sheet" })
    await user.click(opener)
    const sheet = await screen.findByRole("dialog", { name: "Sheet" })
    expect(sheet).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Remove" }))
    const confirm = await screen.findByRole("dialog", { name: "Confirm?" })
    expect(confirm).toBeInTheDocument()
    await waitFor(() => {
      expect(openOverlayCount()).toBe(2)
    })

    expect(await runBlockers(router, "BACK")).toBe(true)
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Confirm?" })).toBeNull()
    })
    expect(screen.getByRole("dialog", { name: "Sheet" })).toBeInTheDocument()
    expect(openOverlayCount()).toBe(1)
    expect(router.state.location.pathname).toBe("/projects")

    expect(await runBlockers(router, "BACK")).toBe(true)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(openOverlayCount()).toBe(0)
    expect(router.state.location.pathname).toBe("/projects")
    expect(opener).toHaveFocus()
  })

  it("leaves a Panel to its URL history and does not block Back when no dialog or sheet is open", async () => {
    const router = await createTestRouter(
      () => (
        <Panel open onOpenChange={() => undefined} title="Panel" closeLabel="Close">
          <p>Panel body</p>
        </Panel>
      ),
      "/work",
    )

    await screen.findByRole("dialog", { name: "Panel" })
    await waitFor(() => {
      expect(router.history._getBlockers()).toHaveLength(1)
    })
    expect(openOverlayCount()).toBe(0)
    expect(await runBlockers(router, "BACK")).toBe(false)
    expect(screen.getByRole("dialog", { name: "Panel" })).toBeInTheDocument()
  })

  it("keeps primitives usable without a router context", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const user = userEvent.setup()
    const Harness = () => {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          <Dialog open={open} onOpenChange={setOpen} title="Dialog" closeLabel="Close">
            <p>Dialog body</p>
          </Dialog>
        </>
      )
    }
    render(<Harness />)

    await user.click(screen.getByRole("button", { name: "Open dialog" }))
    expect(await screen.findByRole("dialog", { name: "Dialog" })).toBeInTheDocument()
    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(warn).not.toHaveBeenCalled()
  })
})
