import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Avatar } from "./Avatar"

describe("names the avatar in both image and initials modes", () => {
  it("names the avatar in both image and initials modes", () => {
    const { rerender } = render(<Avatar name="Ada Lovelace" />)
    const initials = screen.getByRole("img", { name: "Ada Lovelace" })
    expect(initials).toHaveAttribute("aria-label", "Ada Lovelace")
    expect(initials).toHaveTextContent("AL")
    expect(initials).toHaveClass("p-avatar")

    rerender(<Avatar name="Ada Lovelace" src="/avatars/ada.png" />)
    const image = screen.getByRole("img", { name: "Ada Lovelace" })
    expect(image.tagName).toBe("IMG")
    expect(image).toHaveAttribute("alt", "Ada Lovelace")
    expect(image).toHaveAttribute("src", "/avatars/ada.png")

    rerender(<Avatar name="Ada Lovelace" src="/avatars/ada.png" decorative />)
    expect(screen.queryByRole("img")).toBeNull()
    expect(document.querySelector(".p-avatar")).toHaveAttribute("aria-hidden", "true")
  })

  it("supports the three sizes", () => {
    const { rerender } = render(<Avatar name="Alan Turing" size="sm" />)
    expect(document.querySelector(".p-avatar")).toHaveClass("p-avatar--sm")
    rerender(<Avatar name="Alan Turing" size="md" />)
    expect(document.querySelector(".p-avatar")).not.toHaveClass("p-avatar--sm")
    rerender(<Avatar name="Alan Turing" size="lg" />)
    expect(document.querySelector(".p-avatar")).toHaveClass("p-avatar--lg")
  })
})
