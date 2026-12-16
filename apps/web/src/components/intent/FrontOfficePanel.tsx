import { useLayoutEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError } from "../../api/errors"
import { useSendIntentMessage } from "../../api/queries"
import { useIntentMessageHistory, useMeContext } from "../../api/readModels"
import type { IntentMessage } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Avatar } from "../../ui/primitives/Avatar"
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
  const listRef = useRef<HTMLUListElement | null>(null)
  const scrollRef = useRef<{
    intentId: string
    initialized: boolean
    newestKey: string | null
    pageCount: number
    earlierAnchor: { scrollHeight: number; scrollTop: number } | null
  }>({
    intentId: "",
    initialized: false,
    newestKey: null,
    pageCount: 0,
    earlierAnchor: null,
  })

  const stored = page.data?.pages.flatMap((entry) => entry.items) ?? []
  const merged = mergeMessages(stored, confirmed)
  const confirmedIds = new Set(confirmed.map((message) => message.id))
  const pageCount = page.data?.pages.length ?? 0
  const newestOutbox = outbox.at(-1)
  const newestKey = `${merged.at(-1)?.id ?? ""}|${newestOutbox?.id ?? ""}`
  const loadEarlierFailed = page.isFetchNextPageError
  const fetchingEarlier = page.isFetchingNextPage

  useLayoutEffect(() => {
    const element = listRef.current
    const state = scrollRef.current
    if (state.intentId !== intentId) {
      state.intentId = intentId
      state.initialized = false
      state.newestKey = null
      state.pageCount = pageCount
      state.earlierAnchor = null
    }
    if (state.earlierAnchor !== null && loadEarlierFailed && !fetchingEarlier) {
      state.earlierAnchor = null
    }
    if (element === null) return
    const earlierPageLoaded = pageCount > state.pageCount
    state.pageCount = pageCount
    if (state.earlierAnchor !== null && earlierPageLoaded) {
      const anchor = state.earlierAnchor
      state.earlierAnchor = null
      element.scrollTop = anchor.scrollTop + (element.scrollHeight - anchor.scrollHeight)
      state.newestKey = newestKey
      state.initialized = true
      return
    }
    if (!state.initialized) {
      element.scrollTop = element.scrollHeight
      state.initialized = true
      state.newestKey = newestKey
      return
    }
    if (state.newestKey !== newestKey) {
      element.scrollTop = element.scrollHeight
      state.newestKey = newestKey
      state.earlierAnchor = null
    }
  }, [intentId, newestKey, pageCount, loadEarlierFailed, fetchingEarlier])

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

  const loadEarlierError = page.error
  const showEarlier = () => {
    const element = listRef.current
    if (element !== null) {
      scrollRef.current.earlierAnchor = {
        scrollHeight: element.scrollHeight,
        scrollTop: element.scrollTop,
      }
    }
    void page.fetchNextPage()
  }

  const authorOf = (message: IntentMessage): MessageAuthor | null => {
    if (message.author !== null) return message.author
    if (confirmedIds.has(message.id) && me !== undefined) {
      return { userId: me.id, name: me.name, avatarUrl: me.avatarUrl }
    }
    return null
  }

  return (
    <div className="p-intent-office">
      <ul
        ref={listRef}
        className="p-intent-messages"
        tabIndex={0}
        aria-label={t("intent.office.historyTitle")}
      >
        {merged.length === 0 && outbox.length === 0 ? (
          <li className="muted">{t("intent.office.chatEmpty")}</li>
        ) : null}
        {merged.map((message) => {
          const author = message.role === "assistant" ? null : authorOf(message)
          const self = author !== null && me !== undefined && author.userId === me.id
          return (
            <li
              key={message.id}
              className={`p-intent-message p-intent-message--${message.role}${self ? " p-intent-message--self" : ""}`}
            >
              <span className="p-intent-message__meta">
                {message.role === "assistant" ? (
                  <span className="p-intent-message__author">
                    {t("intent.office.intentra")}
                  </span>
                ) : self ? null : author === null ? (
                  <span className="p-intent-message__author">
                    {t("intent.office.authorUnknown")}
                  </span>
                ) : (
                  <span className="p-intent-message__author">
                    <Avatar name={author.name} src={author.avatarUrl} size="sm" />
                    <span>{author.name}</span>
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
            className={`p-intent-message p-intent-message--user p-intent-message--self p-intent-message--${item.status}`}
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
      {page.data !== undefined && !page.hasNextPage && merged.length > 0 ? (
        <p className="muted">{t("intent.office.historyEnd")}</p>
      ) : null}
      {loadEarlierFailed ? (
        <div className="p-intent-block__error">
          <p role="alert">{messageOf(loadEarlierError, t("errors.UNKNOWN"))}</p>
          <Button variant="ghost" size="sm" onClick={showEarlier}>
            {t("intent.office.retry")}
          </Button>
        </div>
      ) : null}
      {page.hasNextPage ? (
        <Button variant="ghost" size="sm" onClick={showEarlier}>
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
        <p className="hint">{t("intentScreen.viewer")}</p>
      )}
    </div>
  )
}
