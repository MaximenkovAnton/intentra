import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { ClaimList } from "./ClaimList"
import type { Claim } from "../../api/types"
import { i18n } from "../../i18n"
import { formatDateTime } from "../../i18n/format"

const claim = (over: Partial<Claim>): Claim => ({
  id: "claim-1",
  projectId: "00000000-0000-4000-8000-000000000001",
  intentId: null,
  key: "runner-cache",
  statement: "The embedding cache returns a hit",
  probe: { type: "test", spec: "test/memory-read.test.ts" },
  expected: "the probe passes",
  status: "fresh",
  codeRef: {
    path: "apps/api/src/memory/search.ts",
    symbol: "search",
    blobSha: "sha-fresh",
  },
  verifiedBy: "runner-1",
  verifiedAt: "2026-11-26T10:00:00.000Z",
  commit: "commit-a",
  blobSha: "sha-fresh",
  createdAt: "2026-11-26T10:00:00.000Z",
  updatedAt: "2026-11-26T10:00:00.000Z",
  ...over,
})

describe("ClaimList", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru")
  })

  it("lists claims with freshness, source, conflict and a detail sheet", async () => {
    render(
      <ClaimList
        claims={[
          claim({}),
          claim({ id: "claim-2", key: "stale", statement: "The old path", status: "stale" }),
          claim({
            id: "claim-3",
            key: "conflict",
            statement: "The outdated statement",
            status: "contradicted",
          }),
          claim({
            id: "claim-4",
            key: "unverified",
            statement: "The new statement",
            status: "unverified",
            codeRef: null,
            verifiedBy: null,
            verifiedAt: null,
            commit: null,
            blobSha: null,
          }),
        ]}
      />,
    )

    expect(screen.getByText("The embedding cache returns a hit")).toBeInTheDocument()
    expect(screen.getByText("The old path")).toBeInTheDocument()
    expect(screen.getByText("The outdated statement")).toBeInTheDocument()
    expect(screen.getByText("The new statement")).toBeInTheDocument()
    expect(screen.getByText("Свежо")).toBeInTheDocument()
    expect(screen.getByText("Устарело")).toBeInTheDocument()
    expect(screen.getByText("Противоречит")).toBeInTheDocument()
    expect(screen.getByText("Конфликт")).toBeInTheDocument()
    expect(screen.getByText("Не проверено")).toBeInTheDocument()
    expect(screen.getByText("Источник не указан")).toBeInTheDocument()
    expect(
      document.querySelector('time[datetime="2026-11-26T10:00:00.000Z"]'),
    ).not.toBeNull()
    expect(document.querySelectorAll(".p-intent-row")).toHaveLength(4)
    const rows = document.querySelectorAll(".p-intent-row")
    expect(within(rows[0] as HTMLElement).getByText("runner-cache")).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole("button", { name: "Почему так" })[0]!)

    expect(await screen.findByRole("dialog", { name: "runner-cache" })).toBeInTheDocument()
    expect(screen.getByText("Тест")).toBeInTheDocument()
    expect(screen.getByText("test/memory-read.test.ts")).toBeInTheDocument()
    expect(screen.getByText("the probe passes")).toBeInTheDocument()
    expect(screen.getByText("runner-1")).toBeInTheDocument()
    expect(
      screen.getByText(formatDateTime("2026-11-26T10:00:00.000Z", i18n.language)),
    ).toBeInTheDocument()
    expect(screen.getByText("commit-a")).toBeInTheDocument()
    expect(screen.getByText("apps/api/src/memory/search.ts#search")).toBeInTheDocument()
  })

  it("shows the empty state for an empty claim list", () => {
    render(<ClaimList claims={[]} />)

    expect(screen.getByText("Память пуста.")).toBeInTheDocument()
    expect(screen.getByText("Решения появятся после первой приёмки.")).toBeInTheDocument()
  })
})
