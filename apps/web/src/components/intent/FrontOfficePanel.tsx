import { useLayoutEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { ApiRequestError } from "../../api/errors"
import { useIntentMessageHistory, useMeContext } from "../../api/readModels"
import type { IntentMessage } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { pluralCategory } from "../../i18n/plural"
import { Avatar } from "../../ui/primitives/Avatar"
import { Button } from "../../ui/primitives/Button"
import { Skeleton } from "../../ui/primitives/Skeleton"
import { IntentComposer } from "./IntentComposer"

type MessageAuthor = NonNullable<IntentMessage["author"]>

const mergeMessages = (server: readonly IntentMessage[]): IntentMessage[] =>
  [...server].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
  )

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiRequestError ? error.message : fallback

export type FrontOfficePanelProps = {
  intentId: string
  collapsed: boolean
  canWrite?: boolean
}

export const FrontOfficePanel = ({
  intentId,
  collapsed,
  canWrite = true,
}: FrontOfficePanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const page = useIntentMessageHistory(intentId)
  const me = useMeContext().data?.user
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
  const merged = mergeMessages(stored)
  const last = merged.at(-1)
  const count = merged.length
  const countLabel = `${t(`intentScreen.conversationCount.${pluralCategory(count)}`, {
    count,
  })}${page.hasNextPage ? "+" : ""}`
  const initialError = page.isError && page.data === undefined
  const pageCount = page.data?.pages.length ?? 0
  const newestKey = merged.at(-1)?.id ?? ""
  const loadEarlierFailed = page.isFetchNextPageError
  const fetchingEarlier = page.isFetchingNextPage
  const loadEarlierError = page.error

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

  const authorOf = (message: IntentMessage): MessageAuthor | null => message.author

  return (
    <section
      className="p-intent-block p-intent-conversation"
      aria-labelledby="intent-conversation-title"
    >
      <details
        className="p-intent-conversation__details"
        open={collapsed ? undefined : true}
        onToggle={(event) => {
          if (!event.currentTarget.open) return
          const element = listRef.current
          if (element !== null) element.scrollTop = element.scrollHeight
        }}
      >
        <summary className="p-intent-conversation__summary">
          <span id="intent-conversation-title" className="p-intent-block__title">
            {t("intentScreen.conversation")}
          </span>
          {count === 0 ? null : (
            <span className="p-intent-conversation__meta">
              {countLabel}
              {last === undefined
                ? null
                : ` · ${t("intentScreen.conversationLast", {
                    time: formatDateTime(last.createdAt, locale),
                  })}`}
            </span>
          )}
        </summary>
        {initialError ? (
          <div className="p-intent-block__error">
            <p role="alert">{messageOf(page.error, t("errors.UNKNOWN"))}</p>
            <Button variant="ghost" size="sm" onClick={() => void page.refetch()}>
              {t("intent.office.retry")}
            </Button>
          </div>
        ) : page.isPending ? (
          <div role="status" aria-busy="true">
            <Skeleton lines={2} />
          </div>
        ) : (
          <div className="p-intent-office">
            <ul
              ref={listRef}
              className="p-intent-messages"
              tabIndex={0}
              aria-label={t("intent.office.historyTitle")}
            >
              {merged.length === 0 ? (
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
          </div>
        )}
        <div className="p-intent-conversation__composer">
          <IntentComposer intentId={intentId} canWrite={canWrite} />
        </div>
      </details>
    </section>
  )
}
