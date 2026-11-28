import { useEffect } from "react"

let dirtyForms = 0

const listeners = new Set<() => void>()

const emit = (): void => {
  for (const listener of listeners) listener()
}

export const subscribeUpdateBlockers = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const isUpdateBlocked = (): boolean => dirtyForms > 0

export const useUnsavedWork = (dirty: boolean): void => {
  useEffect(() => {
    if (!dirty) return
    dirtyForms += 1
    emit()
    return () => {
      dirtyForms = Math.max(0, dirtyForms - 1)
      emit()
    }
  }, [dirty])
}
