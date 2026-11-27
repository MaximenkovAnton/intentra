import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useCreateRegistrationToken } from "../api/queries"
import type { MeContextProject } from "../api/types"
import { formatDateTime } from "../i18n/format"
import { Banner, Button, Dialog, Select } from "../ui/primitives"

export type ConnectRunnerDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  projects: MeContextProject[]
}

export const ConnectRunnerDialog = ({ open, onOpenChange, projects }: ConnectRunnerDialogProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const [projectKey, setProjectKey] = useState(projects[0]?.key ?? "")
  const createToken = useCreateRegistrationToken(projectKey)
  const apiErrorMessage = useApiErrorMessage()

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("runners.connectTitle")}
      closeLabel={t("common.close")}
      footer={
        <Button
          loading={createToken.isPending}
          disabled={projectKey === ""}
          onClick={() => {
            createToken.mutate()
          }}
        >
          {t("runners.token.create")}
        </Button>
      }
    >
      <div className="p-screen__rows">
        <Select
          label={t("runners.project")}
          value={projectKey}
          onChange={(event) => setProjectKey(event.target.value)}
        >
          {projects.map((project) => (
            <option key={project.key} value={project.key}>
              {project.name}
            </option>
          ))}
        </Select>
        {createToken.isError ? (
          <Banner severity="actionError">{apiErrorMessage(createToken.error)}</Banner>
        ) : null}
        {createToken.data === undefined ? null : (
          <div className="p-screen__rows">
            <p className="p-screen__meta">{t("runners.token.title")}</p>
            <code>{createToken.data.token}</code>
            <p className="p-screen__meta">
              {t("runners.token.expires", {
                date: formatDateTime(createToken.data.expiresAt, locale),
              })}
            </p>
            <p className="p-screen__meta">{t("runners.token.hint")}</p>
          </div>
        )}
      </div>
    </Dialog>
  )
}
