import { useSyncExternalStore } from "react"

export const SHORTCUTS_STORAGE_KEY = "intentra.shortcuts"

const listeners = new Set<() => void>()

let current: boolean | null = null

const readStored = (): boolean => {
  try {
    return window.localStorage.getItem(SHORTCUTS_STORAGE_KEY) !== "off"
  } catch {
    return true
  }
}

const emit = (): void => {
  for (const listener of listeners) listener()
}

export const shortcutsEnabled = (): boolean => {
  if (current === null) current = readStored()
  return current
}

export const setShortcutsEnabled = (enabled: boolean): void => {
  current = enabled
  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, enabled ? "on" : "off")
  } catch {
    return
  }
  emit()
}

export const subscribeShortcuts = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useShortcutsEnabled = (): boolean =>
  useSyncExternalStore(subscribeShortcuts, shortcutsEnabled, () => true)
