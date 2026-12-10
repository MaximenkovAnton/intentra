import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { BottomBar } from "./BottomBar"

describe("BottomBar", () => {
  it("renders Work, Projects, Runners, Memory and More in one nav", async () => {
    await i18n.changeLanguage("ru")
    await renderMiniRouter("/overview", () => <BottomBar onOpenMore={() => undefined} />, SHELL_ROUTES)

    const bottom = document.querySelector(".p-shell__bottom") as HTMLElement
    expect(bottom.tagName).toBe("NAV")
    expect(bottom.querySelectorAll(".p-bottom-nav__link")).toHaveLength(5)

    const links = within(bottom).getAllByRole("link")
    expect(links.map((link) => link.textContent)).toEqual([
      "Работа",
      "Проекты",
      "Runner’ы",
      "Память",
    ])
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/work",
      "/projects",
      "/runners",
      "/memory",
    ])
    expect(within(bottom).getByRole("button", { name: "Ещё" })).toHaveTextContent("Ещё")

    expect(within(bottom).queryByRole("link", { name: "Обзор" })).toBeNull()
    expect(within(bottom).queryByRole("link", { name: "Интенты" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Обзор" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Интенты" })).toBeNull()
  })
})
