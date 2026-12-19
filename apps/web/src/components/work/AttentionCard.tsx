import { useTranslation } from "react-i18next"
import type { WorkAttention } from "@intentra/contracts"
import { formatRelativeTime } from "../../i18n/time"
import {
  attentionActionKey,
  attentionHref,
  attentionKindLabelKey,
} from "../../pages/workHome"

export const AttentionCard = ({
  card,
  workspaceName,
}: {
  card: WorkAttention
  workspaceName?: string
}) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const project = card.projectKeys[0]
  const title =
    card.intentTitle ??
    (card.kind === "missing_runner" && project !== undefined
      ? t("work.attention.titles.missingRunner", { project })
      : card.runnerId === null
        ? t(`work.attention.kinds.${card.kind === "gate_failed" ? "gateFailed" : card.kind}`)
        : t("work.attention.titles.runnerOffline", { id: card.runnerId }))

  return (
    <a className="p-work-attention" href={attentionHref(card)}>
      <span className="p-work-attention__kind">{t(attentionKindLabelKey(card.kind))}</span>
      <span className="p-work-attention__title">{title}</span>
      <span className="p-work-attention__meta">
        {workspaceName === undefined || workspaceName === "" ? null : (
          <span className="p-work-attention__workspace">{workspaceName}</span>
        )}
        {card.projectKeys.map((key) => (
          <span key={key} className="p-work-attention__project">
            {key}
          </span>
        ))}
        <time dateTime={card.createdAt}>{formatRelativeTime(card.createdAt, new Date(), locale)}</time>
        {card.kind === "question" && card.questionCount > 1 ? (
          <span>{t("work.attention.questionCount", { count: card.questionCount })}</span>
        ) : null}
      </span>
      <span className="p-work-attention__action">{t(attentionActionKey(card.kind))}</span>
    </a>
  )
}
