import { useQueryClient } from "@tanstack/react-query"
import { useLocation, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef } from "react"
import { isAuthRequiredError } from "../api/errors"
import { sanitizeReturnTo } from "../auth/returnTo"
import { SESSION_EXPIRED_STATE } from "../auth/sessionExpiry"
import { readCache } from "../pwa/readCache"
import type { ReadCache } from "../pwa/readCache"

export type SessionExpiryRedirectProps = {
  readCache?: ReadCache
}

export const SessionExpiryRedirect = ({
  readCache: cache = readCache,
}: SessionExpiryRedirectProps) => {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const redirected = useRef(false)

  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (redirected.current || event.type !== "updated") return
        if (event.query.state.status !== "error") return
        if (!isAuthRequiredError(event.query.state.error)) return
        redirected.current = true
        void (async () => {
          try {
            await cache.clear()
          } catch {
            return undefined
          } finally {
            queryClient.clear()
            void navigate({
              to: "/login",
              search: { returnTo: sanitizeReturnTo(location.href) },
              replace: true,
              state: (previous) => ({ ...previous, ...SESSION_EXPIRED_STATE }),
            })
          }
        })()
      }),
    [cache, location.href, navigate, queryClient],
  )

  return null
}
