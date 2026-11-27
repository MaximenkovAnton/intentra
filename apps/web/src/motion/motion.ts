export type MotionPreference = "on" | "off"

export const MOTION_STORAGE_KEY = "intentra.motion"

export const DEFAULT_MOTION: MotionPreference = "on"

export const isMotionPreference = (value: unknown): value is MotionPreference =>
  value === "on" || value === "off"

export const readStoredMotion = (): MotionPreference => {
  const stored = window.localStorage.getItem(MOTION_STORAGE_KEY)
  return isMotionPreference(stored) ? stored : DEFAULT_MOTION
}

export const applyMotion = (preference: MotionPreference): void => {
  document.documentElement.dataset.motion = preference
}
