import { screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { i18n } from "../i18n"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { IntentMemoryTab } from "./IntentMemoryTab"

const intentId = "00000000-0000-4000-8000-000000000003"

describe("IntentMemoryTab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("shows the intent memory block and its empty state", async () => {
    installApiMock({
      [`GET /api/intents/${intentId}/memory`]: () => jsonResponse({ claims: [], decisions: [] }),
    })

    renderWithProviders(<IntentMemoryTab intentId={intentId} />)

    expect(await screen.findByText("Память пуста.")).toBeInTheDocument()
    expect(screen.getByText("Решения появятся после первой приёмки.")).toBeInTheDocument()
    expect(screen.queryByText(/недоступна/)).toBeNull()
  })
})
