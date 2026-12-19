import { screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../../i18n"
import { installApiMock, jsonResponse } from "../../test/apiMock"
import { meContext } from "../../test/fixtures"
import { renderMiniRouter, SHELL_ROUTES } from "../../test/miniRouter"
import { Rail } from "./Rail"
import type { NavCounts } from "./useNavCounts"

const renderRail = async (counts: Pick<NavCounts, "work" | "runners">) => {
  installApiMock({ "GET /api/me/context": () => jsonResponse(meContext) })
  await renderMiniRouter(
    "/work",
    () => (
      <Rail
        onNewIntent={() => undefined}
        isAdmin={false}
        counts={{ ...counts, onlineRunners: 0, totalRunners: 0 }}
      />
    ),
    SHELL_ROUTES,
  )
}

describe("Rail count labels", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("uses the Russian one, few and many forms", async () => {
    await renderRail({ work: 2, runners: 1 })
    expect(
      await screen.findByRole("link", { name: "Работа, 2 требуют внимания" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Раннеры, 1 требует внимания" }),
    ).toBeInTheDocument()
    const switcher = await screen.findByRole("button", { name: /Платформа/ })
    expect(switcher).toHaveAttribute("title", switcher.getAttribute("aria-label"))
    expect(switcher.getAttribute("title")).toContain("platform")
    expect(switcher.getAttribute("title")).toContain("Владелец")
    expect(switcher.getAttribute("title")).toContain("2 проекта")
  })

  it("uses the English one and plural forms", async () => {
    await i18n.changeLanguage("en")
    await renderRail({ work: 1, runners: 2 })
    expect(await screen.findByRole("link", { name: "Work, 1 needs attention" })).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Runners, 2 need attention" }),
    ).toBeInTheDocument()
  })
})
