import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { Button } from "./Button"
import type { ButtonVariant } from "./Button"

const variants: ButtonVariant[] = ["primary", "secondary", "ghost", "danger", "memory"]

describe("Button", () => {
  it("renders the five variants and ignores activation while loading", async () => {
    for (const variant of variants) {
      const { unmount } = render(
        <Button variant={variant} size="md">
          Отправить
        </Button>,
      )
      const button = screen.getByRole("button", { name: "Отправить" })
      expect(button).toHaveClass("p-button", `p-button--${variant}`, "p-button--md")
      expect(button).not.toHaveAttribute("aria-busy")
      unmount()
    }

    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <Button loading onClick={onClick}>
        Отправить
      </Button>,
    )
    const loadingButton = screen.getByRole("button", { name: "Отправить" })
    expect(loadingButton).toHaveAttribute("aria-busy", "true")

    await user.click(loadingButton)
    expect(onClick).not.toHaveBeenCalled()
  })
})
