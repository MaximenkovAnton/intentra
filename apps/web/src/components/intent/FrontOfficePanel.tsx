import { useTranslation } from "react-i18next"
import { ApiRequestError } from "../../api/errors"
import { useIntentMessageHistory, useMeContext } from "../../api/readModels"
import type { IntentMessage } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { pluralCategory } from "../../i18n/plural"
import { Avatar } from "../../ui/primitives/Avatar"
import { Badge } from "../../ui/primitives/Badge"
import { Button } from "../../ui/primitives/Button"
import { Skeleton } from "../../ui/primitives/Skeleton"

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
}

export const FrontOfficePanel = ({ intentId, collapsed }: FrontOfficePanelProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const page = useIntentMessageHistory(intentId)
  const me = useMeContext().data?.user

  const stored = page.data?.pages.flatMap((entry) => entry.items) ?? []
  const merged = mergeMessages(stored)
  const last = merged.at(-1)
  const count = merged.length
  const countLabel = `${t(`intentScreen.conversationCount.${pluralCategory(count)}`, {
    count,
  })}${page.hasNextPage ? "+" : ""}`
  const initialError = page.isError && page.data === undefined
  const loadEarlierFailed = page.isFetchNextPageError
  const loadEarlierError = page.error

  const authorOf = (message: IntentMessage): MessageAuthor | null => message.author

  return (
    <section
      className="p-intent-block p-intent-conversation"
      aria-labelledby="intent-conversation-title"
    >
      <details className="p-intent-conversation__details" open={collapsed ? undefined : true}>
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
            <ul className="p-intent-messages" aria-label={t("intent.office.historyTitle")}>
              {merged.length === 0 ? (
                <li className="muted">{t("intent.office.chatEmpty")}</li>
              ) : null}
              {merged.map((message) => {
                const author = message.role === "assistant" ? null : authorOf(message)
                const self = author !== null && me !== undefined && author.userId === me.id
                return (
                  <li
                    key={message.id}
                    className={`p-intent-message p-intent-message--${message.role}`}
                  >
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
            </ul>
            {page.data !== undefined && !page.hasNextPage && merged.length > 0 ? (
              <p className="muted">{t("intent.office.historyEnd")}</p>
            ) : null}
            {loadEarlierFailed ? (
              <div className="p-intent-block__error">
                <p role="alert">{messageOf(loadEarlierError, t("errors.UNKNOWN"))}</p>
                <Button variant="ghost" size="sm" onClick={() => void page.fetchNextPage()}>
                  {t("intent.office.retry")}
                </Button>
              </div>
            ) : null}
            {page.hasNextPage ? (
              <Button variant="ghost" size="sm" onClick={() => void page.fetchNextPage()}>
                {t("intent.office.loadEarlier")}
              </Button>
            ) : null}
          </div>
        )}
      </details>
    </section>
  )
}
