import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useInviteMember } from "../../api/queries"
import type { ProjectRole } from "../../auth/permissions"
import { formatDateTime } from "../../i18n/format"
import { Banner, Button, CodeChip, Input, Segmented, Sheet } from "../../ui/primitives"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const isMemberRole = (value: string): value is ProjectRole =>
  value === "owner" || value === "editor" || value === "viewer"

export const InviteMemberSheet = ({
  open,
  workspaceKey,
  onClose,
}: {
  open: boolean
  workspaceKey: string
  onClose: () => void
}) => {
  const { t, i18n } = useTranslation()
  const invite = useInviteMember()
  const apiErrorMessage = useApiErrorMessage()
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<ProjectRole>("viewer")
  const [emailError, setEmailError] = useState<string | undefined>(undefined)
  const emailId = useId()
  const locale = i18n.resolvedLanguage ?? "ru"

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedEmail = email.trim()
    if (trimmedEmail !== "" && !EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError(t("workspace.invite.emailInvalid"))
      document.getElementById(emailId)?.focus()
      return
    }
    setEmailError(undefined)
    invite.mutate({
      key: workspaceKey,
      input: { email: trimmedEmail === "" ? null : trimmedEmail, role },
    })
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={t("workspace.invite.title")}
      closeLabel={t("common.close")}
    >
      {invite.data === undefined ? (
        <form className="p-screen__rows" onSubmit={handleSubmit} noValidate>
          <Input
            id={emailId}
            label={t("workspace.invite.email")}
            hint={t("workspace.invite.emailHint")}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={emailError}
            autoComplete="off"
            autoFocus
          />
          <Segmented
            label={t("workspace.invite.role")}
            value={role}
            onChange={(next) => {
              if (isMemberRole(next)) setRole(next)
            }}
            options={[
              { value: "owner", label: t("workspace.switcher.roles.owner") },
              { value: "editor", label: t("workspace.switcher.roles.editor") },
              { value: "viewer", label: t("workspace.switcher.roles.viewer") },
            ]}
          />
          {invite.isError ? (
            <Banner severity="actionError">{apiErrorMessage(invite.error)}</Banner>
          ) : null}
          <div className="p-screen__actions">
            <Button type="submit" loading={invite.isPending}>
              {t("workspace.invite.submit")}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="p-screen__rows">
          <p className="p-screen__meta">{t("workspace.invite.success")}</p>
          <p className="p-screen__meta">
            {t("workspace.invite.expires", {
              date: formatDateTime(invite.data.invitation.expiresAt, locale),
            })}
          </p>
          <p className="p-screen__meta">{t("workspace.invite.link")}</p>
          <CodeChip
            value={invite.data.link}
            copyLabel={t("common.copy")}
            copiedLabel={t("common.copied")}
          />
          <div className="p-screen__actions">
            <Button variant="secondary" onClick={onClose}>
              {t("common.close")}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
