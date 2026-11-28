import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { Card } from "./Card"
import { EmptyState } from "./EmptyState"
import { ListRow } from "./ListRow"

describe("Content", () => {
  it("renders the card, empty state and one-link list row", async () => {
    const cardView = render(
      <Card title="Обзор интента">
        <p>Тело карточки</p>
        <button type="button">Открыть</button>
      </Card>,
    )
    const card = cardView.container.querySelector("article")
    expect(card).not.toBeNull()
    expect(cardView.container.querySelector("h3")).toHaveTextContent("Обзор интента")
    expect(cardView.container.querySelectorAll("button, a, input, select, textarea")).toHaveLength(1)
    cardView.unmount()

    const emptyView = render(
      <EmptyState
        title="Пока пусто"
        description="Здесь появятся интенты"
        action={<button type="button">Создать</button>}
      />,
    )
    expect(emptyView.container.querySelector("h3")).toHaveTextContent("Пока пусто")
    expect(emptyView.getByText("Здесь появятся интенты")).toBeInTheDocument()
    expect(emptyView.container.querySelectorAll("button, a")).toHaveLength(1)
    emptyView.unmount()

    const onMenu = vi.fn()
    const user = userEvent.setup()
    const rowView = render(
      <ListRow
        title="Проект"
        href="/projects/project"
        meta="2 из 3"
        menu={{ label: "Действия", expanded: false, controls: "row-menu", onClick: onMenu }}
      />,
    )
    const links = rowView.getAllByRole("link")
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveTextContent("Проект")

    const row = rowView.container.querySelector(".p-list-row")
    expect(row).not.toBeNull()
    expect(row?.getAttribute("tabindex")).toBeNull()
    expect(row?.getAttribute("onclick")).toBeNull()
    expect(row?.getAttribute("role")).toBeNull()

    const menuButton = screen.getByRole("button", { name: "Действия" })
    expect(menuButton).toHaveAttribute("aria-haspopup", "menu")
    expect(menuButton).toHaveAttribute("aria-expanded", "false")
    expect(menuButton).toHaveAttribute("aria-controls", "row-menu")
    expect(menuButton.parentElement).toBe(links[0]?.parentElement)

    await user.click(menuButton)
    expect(onMenu).toHaveBeenCalledTimes(1)
  })
})
