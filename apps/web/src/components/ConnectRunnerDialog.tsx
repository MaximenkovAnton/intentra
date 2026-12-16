import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useCreateRegistrationToken } from "../api/queries"
import type { MeContextProject } from "../api/types"
import { formatDateTime } from "../i18n/format"
import { Banner, Button, Listbox, Sheet } from "../ui/primitives"
import type { ButtonSize, ButtonVariant } from "../ui/primitives"

const COPY_FEEDBACK_MS = 1500

type CopyButtonProps = {
  value: string
  label: string
  copiedLabel: string
  variant?: ButtonVariant
  size?: ButtonSize
}

const CopyButton = ({
  value,
  label,
  copiedLabel,
  variant = "secondary",
  size = "sm",
}: CopyButtonProps) => {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      return
    }
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setCopied(false)
    }, COPY_FEEDBACK_MS)
  }

  return (
    <Button
      variant={variant}
      size={size}
      onClick={() => {
        void copy()
      }}
    >
      {copied ? copiedLabel : label}
    </Button>
  )
}

export type ConnectRunnerDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  projects: MeContextProject[]
  initialProjectKey?: string
}

export const ConnectRunnerDialog = ({
  open,
  onOpenChange,
  projects,
  initialProjectKey,
}: ConnectRunnerDialogProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const [projectKey, setProjectKey] = useState(() => {
    const initial = initialProjectKey ?? projects[0]?.key ?? ""
    return projects.some((project) => project.key === initial) ? initial : (projects[0]?.key ?? "")
  })
  const createToken = useCreateRegistrationToken(projectKey)
  const apiErrorMessage = useApiErrorMessage()
  const token = createToken.data?.token
  const serverUrl = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/api/runners/ws`
  const command =
    token === undefined
      ? ""
      : `intentra daemon register --server ${serverUrl} --token ${token} --name my-runner`

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("runners.connectTitle")}
      closeLabel={t("common.close")}
      footer={
        createToken.data === undefined ? (
          <Button
            loading={createToken.isPending}
            disabled={projectKey === ""}
            onClick={() => {
              createToken.mutate()
            }}
          >
            {t("runners.token.create")}
          </Button>
        ) : (
          <>
            <Button
              onClick={() => {
                onOpenChange(false)
              }}
            >
              {t("runners.connectSheet.done")}
            </Button>
            <CopyButton
              value={command}
              label={t("runners.connectSheet.copyCommand")}
              copiedLabel={t("runners.connectSheet.commandCopied")}
              variant="ghost"
              size="md"
            />
          </>
        )
      }
    >
      <div className="p-screen__rows">
        <p className="p-screen__meta">{t("runners.connectSheet.intro")}</p>
        <Listbox
          label={t("runners.project")}
          value={projectKey}
          onValueChange={(next) => {
            setProjectKey(next)
            createToken.reset()
          }}
          options={projects.map((project) => ({ value: project.key, label: project.name }))}
        />
        {createToken.isError ? (
          <Banner severity="actionError">{apiErrorMessage(createToken.error)}</Banner>
        ) : null}
        {createToken.data === undefined ? null : (
          <div className="p-screen__rows">
            <p className="p-screen__meta">{t("runners.connectSheet.tokenTitle")}</p>
            <div className="p-screen__inline">
              <code>{createToken.data.token}</code>
              <CopyButton
                value={createToken.data.token}
                label={t("common.copy")}
                copiedLabel={t("common.copied")}
              />
            </div>
            <p className="p-screen__meta">{t("runners.connectSheet.tokenHint")}</p>
            <p className="p-screen__meta">
              {t("runners.token.expires", {
                date: formatDateTime(createToken.data.expiresAt, locale),
              })}
            </p>
            <p className="p-screen__meta">{t("runners.connectSheet.commandTitle")}</p>
            <code>{command}</code>
            <p className="p-screen__meta">{t("runners.connectSheet.commandHint")}</p>
          </div>
        )}
        <Banner severity="info">
          <span>
            <strong>{t("runners.connectSheet.privacyTitle")}.</strong>{" "}
            {t("runners.connectSheet.privacyText")}
          </span>
        </Banner>
      </div>
    </Sheet>
  )
}
