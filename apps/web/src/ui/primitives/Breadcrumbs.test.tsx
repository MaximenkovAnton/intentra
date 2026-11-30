import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Breadcrumbs } from "./Breadcrumbs"

describe("Breadcrumbs", () => {
  it("renders links and marks the current item", () => {
    render(
      <Breadcrumbs
        label="Хлебные крошки"
        items={[
          { label: "Намерения", href: "/intents" },
          { label: "Проект Alpha", href: "/projects/alpha" },
          { label: "Хранить интенты" },
        ]}
      />,
    )

    const nav = screen.getByRole("navigation", { name: "Хлебные крошки" })
    expect(nav).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Намерения" })).toHaveAttribute("href", "/intents")
    const current = nav.querySelectorAll('[aria-current="page"]')
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent).toBe("Хранить интенты")
    expect(screen.queryByRole("link", { name: "Хранить интенты" })).toBeNull()
  })
})
