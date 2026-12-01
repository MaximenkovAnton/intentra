import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError } from "../../api/errors"
import { useSendIntentMessage } from "../../api/queries"
import { useIntentMessageHistory, useMeContext } from "../../api/readModels"
import type { IntentMessage } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Avatar } from "../../ui/primitives/Avatar"
import { Badge } from "../../ui/primitives/Badge"
import { Button } from "../../ui/primitives/Button"
import { Textarea } from "../../ui/primitives/Field"
import { Skeleton } from "../../ui/primitives/Skeleton"

const MAX_BODY = 20_000

type OutboxItem = {
  id: string
  body: string
  status: "sending" | "failed"
}

type MessageAuthor = NonNullable<IntentMessage["author"]>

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

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiRequestError ? error.message : fallback

export type FrontOfficePanelProps = {
  intentId: string
  canWrite: boolean
}

export const FrontOfficePanel = ({ intentId, canWrite }: FrontOfficePanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const page = useIntentMessageHistory(intentId)
  const me = useMeContext().data?.user
  const send = useSendIntentMessage(intentId)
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

  if (page.isPending) {
    return (
      <div role="status" aria-busy="true">
        <Skeleton lines={2} />
      </div>
    )
  }

  if (page.isError && page.data === undefined) {
    return (
      <div className="p-intent-block__error">
        <p role="alert">{messageOf(page.error, t("errors.UNKNOWN"))}</p>
        <Button variant="ghost" size="sm" onClick={() => void page.refetch()}>
          {t("intent.office.retry")}
        </Button>
      </div>
    )
  }

  const stored = page.data?.pages.flatMap((entry) => entry.items) ?? []
  const merged = mergeMessages(stored, confirmed)
  const confirmedIds = new Set(confirmed.map((message) => message.id))
  const loadEarlierFailed = page.isFetchNextPageError
  const loadEarlierError = page.error
  const fetchEarlier = page.fetchNextPage

  const authorOf = (message: IntentMessage): MessageAuthor | null => {
    if (message.author !== null) return message.author
    if (confirmedIds.has(message.id) && me !== undefined) {
      return { userId: me.id, name: me.name, avatarUrl: me.avatarUrl }
    }
    return null
  }

  return (
    <div className="p-intent-office">
      <ul className="p-intent-messages" aria-label={t("intent.office.historyTitle")}>
        {merged.length === 0 && outbox.length === 0 ? (
          <li className="muted">{t("intent.office.chatEmpty")}</li>
        ) : null}
        {merged.map((message) => {
          const author = message.role === "assistant" ? null : authorOf(message)
          const self = author !== null && me !== undefined && author.userId === me.id
          return (
            <li key={message.id} className={`p-intent-message p-intent-message--${message.role}`}>
              <span className="p-intent-message__meta">
                {message.role === "assistant" ? (
                  <span className="p-intent-message__author">
                    {t("intent.office.intentra")}
                  </span>
                ) : author === null ? (
                  <span className="p-intent-message__author">
                    {t("intent.office.authorUnknown")}
                  </span>
                ) : (
                  <span className="p-intent-message__author">
                    <Avatar name={author.name} src={author.avatarUrl} size="sm" />
                    <span>{author.name}</span>
                    {self ? <Badge tone="info">{t("intent.office.authorSelf")}</Badge> : null}
                  </span>
                )}
                <time dateTime={message.createdAt}>
                  {formatDateTime(message.createdAt, locale)}
                </time>
              </span>
              <span className="p-intent-message__body">{message.body}</span>
            </li>
          )
        })}
        {outbox.map((item) => (
          <li
            key={item.id}
            className={`p-intent-message p-intent-message--user p-intent-message--${item.status}`}
          >
            <span className="p-intent-message__meta">
              {me === undefined ? null : (
                <span className="p-intent-message__author">
                  <Avatar name={me.name} src={me.avatarUrl} size="sm" />
                  <span>{me.name}</span>
                  <Badge tone="info">{t("intent.office.authorSelf")}</Badge>
                </span>
              )}
            </span>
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
      {page.data !== undefined && !page.hasNextPage && merged.length > 0 ? (
        <p className="muted">{t("intent.office.historyEnd")}</p>
      ) : null}
      {loadEarlierFailed ? (
        <div className="p-intent-block__error">
          <p role="alert">{messageOf(loadEarlierError, t("errors.UNKNOWN"))}</p>
          <Button variant="ghost" size="sm" onClick={() => void fetchEarlier()}>
            {t("intent.office.retry")}
          </Button>
        </div>
      ) : null}
      {page.hasNextPage ? (
        <Button variant="ghost" size="sm" onClick={() => void page.fetchNextPage()}>
          {t("intent.office.loadEarlier")}
        </Button>
      ) : null}
      {canWrite ? (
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
