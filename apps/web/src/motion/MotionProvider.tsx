import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { applyMotion, MOTION_STORAGE_KEY, readStoredMotion } from "./motion"
import type { MotionPreference } from "./motion"

type MotionContextValue = {
  preference: MotionPreference
  setPreference: (preference: MotionPreference) => void
}

const MotionContext = createContext<MotionContextValue | null>(null)

export const MotionProvider = ({ children }: { children: ReactNode }) => {
  const [preference, setPreferenceState] = useState<MotionPreference>(readStoredMotion)

  useEffect(() => {
    applyMotion(preference)
  }, [preference])

  const setPreference = useCallback((next: MotionPreference) => {
    window.localStorage.setItem(MOTION_STORAGE_KEY, next)
    setPreferenceState(next)
  }, [])

  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference])

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>
}

export const useMotion = (): MotionContextValue => {
  const value = useContext(MotionContext)
  if (value === null) throw new Error("useMotion must be used inside MotionProvider")
  return value
}
