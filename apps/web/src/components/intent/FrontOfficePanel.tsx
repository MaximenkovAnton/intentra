import { Link } from "@tanstack/react-router"
import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useSendIntentMessage } from "../../api/queries"
import { useIntentMessagePage } from "../../api/readModels"
import type { IntentMessage } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Button } from "../../ui/primitives/Button"
import { Textarea } from "../../ui/primitives/Field"
import { Skeleton } from "../../ui/primitives/Skeleton"

const MAX_BODY = 20_000

type OutboxItem = {
  id: string
  body: string
  status: "sending" | "failed"
}

const mergeMessages = (
  server: readonly IntentMessage[],
  confirmed: readonly IntentMessage[],
): IntentMessage[] => {
  const byId = new Map(server.map((message) => [message.id, message]))
  for (const message of confirmed) byId.set(message.id, message)
  return [...byId.values()].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
  )
}

export type FrontOfficePanelProps = {
  intentId: string
  variant: "preview" | "full"
  canWrite: boolean
}

export const FrontOfficePanel = ({ intentId, variant, canWrite }: FrontOfficePanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const page = useIntentMessagePage(intentId)
  const send = useSendIntentMessage(intentId)
  const apiErrorMessage = useApiErrorMessage()
  const [draft, setDraft] = useState("")
  const [validation, setValidation] = useState<string | null>(null)
  const [outbox, setOutbox] = useState<OutboxItem[]>([])
  const [confirmed, setConfirmed] = useState<IntentMessage[]>([])

  const dispatch = (item: OutboxItem) => {
    send.mutate(
      { body: item.body },
      {
        onSuccess: (message) => {
          setConfirmed((current) => [...current, message])
          setOutbox((current) => current.filter((entry) => entry.id !== item.id))
        },
        onError: () => {
          setOutbox((current) =>
            current.map((entry) =>
              entry.id === item.id ? { ...entry, status: "failed" as const } : entry,
            ),
          )
        },
      },
    )
  }

  const sendBody = (body: string) => {
    const item: OutboxItem = {
      id:
        typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      body,
      status: "sending",
    }
    setOutbox((current) => [...current, item])
    dispatch(item)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = draft.trim()
    if (trimmed === "") {
      setValidation(t("intent.office.messageRequired"))
      return
    }
    setValidation(null)
    setDraft("")
    sendBody(trimmed)
  }

  const retry = (item: OutboxItem) => {
    setOutbox((current) =>
      current.map((entry) =>
        entry.id === item.id ? { ...entry, status: "sending" as const } : entry,
      ),
    )
    dispatch(item)
  }

  const merged = mergeMessages(page.data?.items ?? [], confirmed)
  const visible = variant === "preview" ? merged.slice(-2) : merged

  if (page.isPending) {
    return (
      <div role="status" aria-busy="true">
        <Skeleton lines={2} />
      </div>
    )
  }

  if (page.isError) {
    return (
      <div className="p-intent-block__error">
        <p role="alert">{apiErrorMessage(page.error)}</p>
        <Button variant="ghost" size="sm" onClick={() => void page.refetch()}>
          {t("intent.overview.retry")}
        </Button>
      </div>
    )
  }

  return (
    <div className={variant === "preview" ? "p-intent-office-preview" : "p-intent-office"}>
      <ul className="p-intent-messages" aria-label={t("intent.office.historyTitle")}>
        {visible.length === 0 && outbox.length === 0 ? (
          <li className="muted">{t("intent.office.chatEmpty")}</li>
        ) : null}
        {visible.map((message) => (
          <li key={message.id} className={`p-intent-message p-intent-message--${message.role}`}>
            <span className="p-intent-message__meta">
              {t(`intent.office.roles.${message.role}`)} ·{" "}
              {formatDateTime(message.createdAt, locale)}
            </span>
            <span className="p-intent-message__body">{message.body}</span>
          </li>
        ))}
        {outbox.map((item) => (
          <li
            key={item.id}
            className={`p-intent-message p-intent-message--user p-intent-message--${item.status}`}
          >
            <span className="p-intent-message__body">{item.body}</span>
            {item.status === "failed" ? (
              <span className="p-intent-message__error">
                {t("intent.office.sendFailed")}
                <Button variant="ghost" size="sm" onClick={() => retry(item)}>
                  {t("intent.office.retry")}
                </Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {variant === "preview" ? (
        <>
          <Link
            id="front-office-trigger"
            className="p-button p-button--ghost p-button--sm"
            to="/intents/$id"
            params={{ id: intentId }}
            search={{ office: "1" }}
          >
            {t("intent.office.drawerTitle")}
          </Link>
          {canWrite ? null : <p className="hint">{t("intent.office.readOnly")}</p>}
        </>
      ) : canWrite ? (
        <form className="p-intent-composer" onSubmit={submit} noValidate>
          <Textarea
            label={t("intent.office.messageLabel")}
            value={draft}
            maxLength={MAX_BODY}
            placeholder={t("intent.office.messagePlaceholder")}
            onChange={(event) => setDraft(event.target.value)}
          />
          <span className="p-intent-composer__counter">
            {t("intent.office.counter", { value: draft.length })}
          </span>
          {validation === null ? null : (
            <p className="field__error" role="alert">
              {validation}
            </p>
          )}
          <Button type="submit" variant="primary" size="sm">
            {t("intent.office.send")}
          </Button>
        </form>
      ) : (
        <p className="hint">{t("intent.office.readOnly")}</p>
      )}
    </div>
  )
}
