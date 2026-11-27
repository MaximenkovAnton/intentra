import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import {
  applyTheme,
  DEFAULT_THEME_MODE,
  prefersDark,
  readStoredMode,
  subscribeToSystemTheme,
  THEME_STORAGE_KEY,
} from "./theme"
import type { ResolvedTheme, ThemeMode } from "./theme"

type ThemeContextValue = {
  mode: ThemeMode
  resolvedTheme: ResolvedTheme
  setMode: (mode: ThemeMode) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [mode, setModeState] = useState<ThemeMode>(() => readStoredMode() ?? DEFAULT_THEME_MODE)
  const [systemDark, setSystemDark] = useState<boolean>(() => prefersDark())
  const resolvedTheme: ResolvedTheme = mode === "system" ? (systemDark ? "dark" : "light") : mode

  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  useEffect(() => subscribeToSystemTheme(() => setSystemDark(prefersDark())), [])

  const setMode = useCallback((next: ThemeMode) => {
    window.localStorage.setItem(THEME_STORAGE_KEY, next)
    setModeState(next)
  }, [])

  const value = useMemo(() => ({ mode, resolvedTheme, setMode }), [mode, resolvedTheme, setMode])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = (): ThemeContextValue => {
  const value = useContext(ThemeContext)
  if (value === null) throw new Error("useTheme must be used inside ThemeProvider")
  return value
}
