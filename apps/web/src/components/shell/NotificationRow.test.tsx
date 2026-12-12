import { screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import type { NotificationItem } from "../../api/types"
import { i18n } from "../../i18n"
import { renderWithProviders } from "../../test/render"
import { NotificationRow } from "./NotificationRow"

const intentA = "00000000-0000-4000-8000-000000000101"
const intentB = "00000000-0000-4000-8000-000000000102"
const intentC = "00000000-0000-4000-8000-000000000103"
const questionId = "00000000-0000-4000-8000-000000000201"
const runnerId = "00000000-0000-4000-8000-000000000301"

const notification = (
  overrides: Partial<NotificationItem> & Pick<NotificationItem, "kind" | "title" | "status">,
): NotificationItem => ({
  id: "00000000-0000-4000-8000-000000000601",
  workspaceId: null,
  project: { id: "00000000-0000-4000-8000-000000000011", key: "alpha", name: "Alpha" },
  projectKeys: ["alpha"],
  intentId: null,
  questionId: null,
  taskId: null,
  runnerId: null,
  createdAt: "2026-12-12T09:00:00.000Z",
  readAt: null,
  resolvedAt: null,
  ...overrides,
})

const rowLink = (title: string): HTMLAnchorElement => {
  const link = screen.getByText(title).closest("a")
  if (link === null) throw new Error(`no anchor row around ${title}`)
  return link as HTMLAnchorElement
}

const TARGETS: ReadonlyArray<{
  name: string
  item: NotificationItem
  href: string
}> = [
  {
    name: "an escalation opens its question",
    item: notification({
      kind: "escalation",
      title: "Alpha rollout",
      status: "resolved",
      intentId: intentA,
      questionId,
    }),
    href: `/intents/${intentA}?q=${questionId}`,
  },
  {
    name: "an acceptance opens the acceptance panel",
    item: notification({
      kind: "acceptance",
      title: "Beta acceptance",
      status: "read",
      intentId: intentB,
    }),
    href: `/intents/${intentB}?panel=acceptance`,
  },
  {
    name: "a failed gate with a task opens the task",
    item: notification({
      kind: "gate_failed",
      title: "Гейт сборки",
      status: "read",
      intentId: intentC,
      taskId: "task-1",
    }),
    href: `/intents/${intentC}?panel=execution&task=task-1`,
  },
  {
    name: "a failed gate without a task opens the execution panel",
    item: notification({
      kind: "gate_failed",
      title: "Гейт сборки без задачи",
      status: "read",
      intentId: intentC,
    }),
    href: `/intents/${intentC}?panel=execution`,
  },
  {
    name: "an offline runner opens its runner row",
    item: notification({
      kind: "runner_offline",
      title: "build-box",
      status: "read",
      projectKeys: ["alpha", "beta"],
      runnerId,
    }),
    href: `/runners?runner=${runnerId}`,
  },
]

describe("NotificationRow", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it.each(TARGETS)("opens the exact target for $name", ({ item, href }) => {
    renderWithProviders(<NotificationRow notification={item} />)

    expect(rowLink(item.title)).toHaveAttribute("href", href)
  })

  it.each([
    {
      name: "an escalation without a question",
      item: notification({ kind: "escalation", title: "Без вопроса", status: "resolved", intentId: intentA }),
    },
    {
      name: "a failed gate without an intent",
      item: notification({
        kind: "gate_failed",
        title: "Без интента",
        status: "read",
        taskId: "task-1",
      }),
    },
    {
      name: "an offline runner without a runner",
      item: notification({ kind: "runner_offline", title: "Без раннера", status: "read" }),
    },
  ])("falls back to the Journal for $name", ({ item }) => {
    renderWithProviders(<NotificationRow notification={item} />)

    expect(rowLink(item.title)).toHaveAttribute("href", "/notifications")
  })

  it("renders the row as a link without an action control", () => {
    const item = notification({
      kind: "escalation",
      title: "Без действий",
      status: "resolved",
      intentId: intentA,
      questionId,
    })
    renderWithProviders(<NotificationRow notification={item} />)

    const link = rowLink(item.title)
    expect(within(link).queryAllByRole("button")).toHaveLength(0)
    expect(link.querySelectorAll("button")).toHaveLength(0)
  })
})
