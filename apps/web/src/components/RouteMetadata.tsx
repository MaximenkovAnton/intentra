import { useQuery } from "@tanstack/react-query"
import { useParams, useRouterState } from "@tanstack/react-router"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { intentQueryOptions } from "../api/queries"

type TitleStaticData = { titleKey?: string }

const DEFAULT_TITLE_KEY = "titles.landing"

const titleKeyOf = (matches: ReadonlyArray<{ staticData: unknown }>): string =>
  matches.reduce<string>(
    (current, match) => (match.staticData as TitleStaticData).titleKey ?? current,
    DEFAULT_TITLE_KEY,
  )

export const RouteMetadata = () => {
  const { t } = useTranslation()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const isLoading = useRouterState({ select: (state) => state.status !== "idle" })
  const titleKey = useRouterState({ select: (state) => titleKeyOf(state.matches) })
  const params = useParams({ strict: false }) as { id?: string }
  const intentId = pathname.startsWith("/intents/") ? params.id : undefined
  const intent = useQuery({ ...intentQueryOptions(intentId ?? ""), enabled: intentId !== undefined })
  const intentTitle = intent.data?.intent.title

  useEffect(() => {
    const surface = t(titleKey)
    document.title =
      intentTitle === undefined ? `${surface} — Intentra` : `${intentTitle} — ${surface} — Intentra`
  }, [intentTitle, titleKey, t])

  const focusedPathnameRef = useRef<string | null>(null)

  useEffect(() => {
    if (isLoading) return
    if (focusedPathnameRef.current === null) {
      focusedPathnameRef.current = pathname
      return
    }
    if (focusedPathnameRef.current === pathname) return
    focusedPathnameRef.current = pathname
    let attempts = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const focusHeading = () => {
      const heading = document.querySelector<HTMLElement>("#main-content h1")
      if (heading !== null) {
        heading.setAttribute("tabindex", "-1")
        heading.focus({ preventScroll: true })
        return
      }
      attempts += 1
      if (attempts < 20) timer = setTimeout(focusHeading, 25)
    }
    focusHeading()
    return () => {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [isLoading, pathname])

  return null
}
