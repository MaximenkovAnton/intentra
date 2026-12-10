import { useEffect } from "react"

export const VISUAL_VIEWPORT_HEIGHT_PROPERTY = "--visual-viewport-height"

export const KEYBOARD_INSET_PROPERTY = "--keyboard-inset"

export const keyboardInsetOf = (
  innerHeight: number,
  viewportHeight: number,
  offsetTop: number,
): number => Math.max(0, Math.round(innerHeight - viewportHeight - offsetTop))

export const useVisualViewport = (): void => {
  useEffect(() => {
    const viewport = window.visualViewport
    if (viewport === undefined || viewport === null) return

    const write = () => {
      const root = document.documentElement
      root.style.setProperty(
        VISUAL_VIEWPORT_HEIGHT_PROPERTY,
        `${String(Math.round(viewport.height))}px`,
      )
      root.style.setProperty(
        KEYBOARD_INSET_PROPERTY,
        `${String(keyboardInsetOf(window.innerHeight, viewport.height, viewport.offsetTop))}px`,
      )
    }

    write()
    viewport.addEventListener("resize", write)
    viewport.addEventListener("scroll", write)
    return () => {
      viewport.removeEventListener("resize", write)
      viewport.removeEventListener("scroll", write)
      document.documentElement.style.removeProperty(VISUAL_VIEWPORT_HEIGHT_PROPERTY)
      document.documentElement.style.removeProperty(KEYBOARD_INSET_PROPERTY)
    }
  }, [])
}
