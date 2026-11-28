import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const html = readFileSync(resolve(process.cwd(), "public/offline.html"), "utf8")

describe("offline page", () => {
  it("is a self-contained offline page in both languages", () => {
    expect(html).toContain("Нет связи")
    expect(html).toContain("Приложение ещё не загружено")
    expect(html).toContain("Повторить")
    expect(html).toContain("You are offline")
    expect(html).toContain("Retry")
    expect(html).not.toMatch(/(?:src|href)=["']https?:\/\//)
    expect(html).not.toContain("<script")
    expect(html).not.toContain("@import")
  })
})
