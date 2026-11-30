import { useLocation, useNavigate } from "@tanstack/react-router"
import { useEffect } from "react"
import { useMe } from "../api/queries"
import { isSessionExpiredState } from "../auth/sessionExpiry"

export const SignedInRedirect = () => {
  const me = useMe()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (isSessionExpiredState(location.state)) return
    if (me.status !== "success") return
    void navigate({ to: "/overview", replace: true })
  }, [location.state, me.status, navigate])

  return null
}
