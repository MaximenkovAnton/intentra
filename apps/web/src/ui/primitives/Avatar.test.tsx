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

  it("renders only CSP-safe avatar sources", () => {
    const { rerender } = render(<Avatar name="Ada Lovelace" src="/avatars/ada.png" />)
    expect(screen.getByRole("img", { name: "Ada Lovelace" }).tagName).toBe("IMG")
    expect(screen.getByRole("img", { name: "Ada Lovelace" })).toHaveAttribute(
      "src",
      "/avatars/ada.png",
    )

    for (const unsafe of [
      "https://id.example/ada.png",
      "//evil.example/a.png",
      "/\\evil.example/pixel.png",
      "/\t/evil.example/pixel.png",
      "/\n/evil.example/pixel.png",
    ]) {
      rerender(<Avatar name="Ada Lovelace" src={unsafe} />)
      expect(document.querySelector("img")).toBeNull()
      expect(screen.getByRole("img", { name: "Ada Lovelace" }).tagName).toBe("SPAN")
      expect(screen.getByText("AL")).toBeInTheDocument()
    }

    rerender(<Avatar name="Ada Lovelace" src="data:image/png;base64,iVBORw0KGgo=" />)
    expect(document.querySelector("img")).toHaveAttribute(
      "src",
      "data:image/png;base64,iVBORw0KGgo=",
    )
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
