import { useEffect, useState } from "react"

const COMPACT_QUERY = "(max-width: 767px)"

const canMatch = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"

const matchesCompact = (): boolean => (canMatch() ? window.matchMedia(COMPACT_QUERY).matches : false)

export const useIsCompact = (): boolean => {
  const [compact, setCompact] = useState(matchesCompact)

  useEffect(() => {
    if (!canMatch()) return
    const query = window.matchMedia(COMPACT_QUERY)
    const update = (event: MediaQueryListEvent) => {
      setCompact(event.matches)
    }
    setCompact(query.matches)
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", update)
      return () => {
        query.removeEventListener("change", update)
      }
    }
    query.addListener(update)
    return () => {
      query.removeListener(update)
    }
  }, [])

  return compact
}
