import { useSyncExternalStore } from "react"

export type Density = "comfortable" | "compact"

export const DENSITY_STORAGE_KEY = "intentra.density"
export const DEFAULT_DENSITY: Density = "comfortable"

const listeners = new Set<() => void>()

export const isDensity = (value: unknown): value is Density =>
  value === "comfortable" || value === "compact"

export const readStoredDensity = (): Density => {
  try {
    const stored = window.localStorage.getItem(DENSITY_STORAGE_KEY)
    return isDensity(stored) ? stored : DEFAULT_DENSITY
  } catch {
    return DEFAULT_DENSITY
  }
}

export const applyDensity = (density: Density): void => {
  document.documentElement.dataset.density = density
}

const emit = (): void => {
  for (const listener of listeners) listener()
}

export const setDensity = (density: Density): void => {
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density)
  } catch {
    // Apply the value for this session even when storage is unavailable.
  }
  applyDensity(density)
  emit()
}

export const subscribeDensity = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useDensity = (): Density =>
  useSyncExternalStore(subscribeDensity, readStoredDensity, () => DEFAULT_DENSITY)
