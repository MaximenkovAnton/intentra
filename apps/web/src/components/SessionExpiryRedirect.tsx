import { useQueryClient } from "@tanstack/react-query"
import { useLocation, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef } from "react"
import { isAuthRequiredError } from "../api/errors"
import { queryKeys } from "../api/queries"
import { sanitizeReturnTo } from "../auth/returnTo"
import { SESSION_EXPIRED_STATE } from "../auth/sessionExpiry"

export const SessionExpiryRedirect = () => {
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
        queryClient.removeQueries({ queryKey: queryKeys.me })
        void navigate({
          to: "/login",
          search: { returnTo: sanitizeReturnTo(location.href) },
          replace: true,
          state: (previous) => ({ ...previous, ...SESSION_EXPIRED_STATE }),
        })
      }),
    [location.href, navigate, queryClient],
  )

  return null
}
