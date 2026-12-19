import { i18n } from "./index"

export type PluralCategory = "one" | "few" | "many"

/**
 * The Russian forms map to one/few/many; English needs one for 1 and the plural
 * form for every other count, including 21 and 101.
 */
export const pluralCategory = (count: number): PluralCategory => {
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ru"
  if (language.startsWith("en")) {
    return count === 1 ? "one" : "many"
  }
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return "one"
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "few"
  return "many"
}
