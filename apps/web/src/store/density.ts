import { useSyncExternalStore } from "react"

export type Density = "comfortable" | "compact"

export const DENSITY_STORAGE_KEY = "intentra.density"
export const DEFAULT_DENSITY: Density = "comfortable"

const listeners = new Set<() => void>()

export const isDensity = (value: unknown): value is Density =>
  value === "comfortable" || value === "compact"

export const readLocalDensity = (): Density | null => {
  try {
    const stored = window.localStorage.getItem(DENSITY_STORAGE_KEY)
    return isDensity(stored) ? stored : null
  } catch {
    return null
  }
}

export const readStoredDensity = (): Density => readLocalDensity() ?? DEFAULT_DENSITY

export type DensityResolution = {
  readonly density: Density
  readonly migrate: boolean
}

/**
 * The account is the source of truth once it carries a non-default density. A
 * non-default local value migrates to the default account on the first load;
 * an explicit account value wins over a stale local fallback.
 */
export const reconcileDensity = (
  account: Density,
  local: Density | null,
): DensityResolution => {
  if (
    local !== null &&
    local !== account &&
    account === DEFAULT_DENSITY &&
    local !== DEFAULT_DENSITY
  ) {
    return { density: local, migrate: true }
  }
  return { density: account, migrate: false }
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
