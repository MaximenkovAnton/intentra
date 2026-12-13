import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError, isAuthRequiredError } from "../api/errors"
import { meQueryOptions, useAcceptInvitation } from "../api/queries"
import { useSetActiveWorkspace } from "../api/readModels"

const TOKEN_STORAGE_KEY = "intentra.invite.token"
const MAX_TOKEN_LENGTH = 200

type InviteToken =
  | { kind: "valid"; token: string }
  | { kind: "invalid" }

const readToken = (): InviteToken => {
  const hash = window.location.hash
  if (hash !== "") {
    const token = hash.startsWith("#") ? hash.slice(1) : hash
    if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return { kind: "invalid" }
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
    window.history.replaceState(null, "", "/invite")
    return { kind: "valid", token }
  }
  const stored = window.sessionStorage.getItem(TOKEN_STORAGE_KEY)
  if (stored === null || stored.length === 0 || stored.length > MAX_TOKEN_LENGTH) {
    return { kind: "invalid" }
  }
  return { kind: "valid", token: stored }
}

const failureKey = (error: unknown): string => {
  if (error instanceof ApiRequestError) {
    if (error.status === 404) return "invite.notFound"
    if (error.status === 403) return "invite.forbidden"
    if (error.status === 409) return "invite.conflict"
  }
  return "invite.failed"
}

export const InvitePage = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [token] = useState<InviteToken>(readToken)
  const me = useQuery({ ...meQueryOptions, enabled: token.kind === "valid" })
  const acceptInvitation = useAcceptInvitation()
  const setActiveWorkspace = useSetActiveWorkspace()
  const [failure, setFailure] = useState<string | null>(null)
  const started = useRef(false)
  const authRequired = me.isError && isAuthRequiredError(me.error)

  useEffect(() => {
    if (!authRequired) return
    void navigate({ to: "/login", search: { returnTo: "/invite" }, replace: true })
  }, [authRequired, navigate])

  useEffect(() => {
    if (token.kind !== "valid" || me.status !== "success" || started.current) return
    started.current = true
    void (async () => {
      try {
        const result = await acceptInvitation.mutateAsync(token.token)
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
        await setActiveWorkspace.mutateAsync({ workspaceKey: result.key })
        await navigate({ to: "/work", replace: true })
      } catch (error) {
        setFailure(failureKey(error))
      }
    })()
  }, [acceptInvitation, me.status, navigate, setActiveWorkspace, token])

  return (
    <div className="p-public__panel">
      <h1>{t("invite.title")}</h1>
      {token.kind === "invalid" ? (
        <p role="alert">{t("invite.invalid")}</p>
      ) : (
        <>
          {authRequired ? <p role="status">{t("auth.redirecting")}</p> : null}
          {failure !== null ? <p role="alert">{t(failure)}</p> : null}
          {failure === null && !authRequired ? (
            <p role="status">
              {me.status === "success" ? t("invite.accepting") : t("invite.checking")}
            </p>
          ) : null}
          {me.isError && !authRequired ? (
            <p role="alert">{t("invite.failed")}</p>
          ) : null}
        </>
      )}
    </div>
  )
}
