export type ThemeMode = "light" | "dark" | "system"

export type Theme = ThemeMode

export type ResolvedTheme = "light" | "dark"

export const THEME_STORAGE_KEY = "intentra.theme"

export const THEME_QUERY = "(prefers-color-scheme: dark)"

export const THEME_COLORS = {
  light: "#F5F8FA",
  dark: "#05070A",
} as const satisfies Record<ResolvedTheme, string>

export const DEFAULT_THEME_MODE: ThemeMode = "dark"

export const isThemeMode = (value: unknown): value is ThemeMode =>
  value === "light" || value === "dark" || value === "system"

export const readStoredMode = (): ThemeMode | null => {
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
  return isThemeMode(stored) ? stored : null
}

export const prefersDark = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia(THEME_QUERY).matches

export const resolveTheme = (mode: ThemeMode): ResolvedTheme =>
  mode === "system" ? (prefersDark() ? "dark" : "light") : mode

export const applyTheme = (theme: ResolvedTheme): void => {
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta !== null) meta.setAttribute("content", THEME_COLORS[theme])
}

export const subscribeToSystemTheme = (listener: () => void): (() => void) => {
  if (typeof window.matchMedia !== "function") return () => {}
  const query = window.matchMedia(THEME_QUERY)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}
