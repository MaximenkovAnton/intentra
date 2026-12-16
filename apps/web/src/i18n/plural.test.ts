import { afterEach, describe, expect, it } from "vitest"
import { i18n } from "./index"
import { pluralCategory } from "./plural"

afterEach(async () => {
  await i18n.changeLanguage("ru")
})

describe("pluralCategory", () => {
  it("uses the Russian one/few/many forms for Russian", async () => {
    await i18n.changeLanguage("ru")
    expect(pluralCategory(1)).toBe("one")
    expect(pluralCategory(2)).toBe("few")
    expect(pluralCategory(5)).toBe("many")
    expect(pluralCategory(11)).toBe("many")
    expect(pluralCategory(21)).toBe("one")
    expect(pluralCategory(22)).toBe("few")
  })

  it("uses the English singular only for one", async () => {
    await i18n.changeLanguage("en")
    expect(pluralCategory(0)).toBe("many")
    expect(pluralCategory(1)).toBe("one")
    expect(pluralCategory(2)).toBe("many")
    expect(pluralCategory(21)).toBe("many")
    expect(pluralCategory(101)).toBe("many")
  })
})
