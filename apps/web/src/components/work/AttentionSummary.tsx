import { useTranslation } from "react-i18next"
import type { WorkAttention } from "@intentra/contracts"
import { pluralCategory } from "../../i18n/plural"
import {
  attentionActionKey,
  attentionHref,
  attentionKindLabelKey,
  attentionSummaryOf,
} from "../../pages/workHome"
import { CountBadge } from "../../ui/primitives/CountBadge"

type AttentionSummaryProps = {
  attention: readonly WorkAttention[]
  workspaceName: string
  expanded: boolean
  onToggle: () => void
}

export const AttentionSummary = ({
  attention,
  workspaceName,
  expanded,
  onToggle,
}: AttentionSummaryProps) => {
  const { t } = useTranslation()
  const summary = attentionSummaryOf(attention)
  const primary = summary.primary
  if (primary === null) return null

  const title =
    primary.kind === "question" && summary.questionCount > 0
      ? t(`work.attention.summary.questions.${pluralCategory(summary.questionCount)}`, {
          count: summary.questionCount,
        })
      : (primary.intentTitle ?? t(attentionKindLabelKey(primary.kind)))
  const meta = [workspaceName, primary.projectKeys.join(", "), primary.intentTitle]
    .filter((part) => part !== "")
    .join(" · ")
  const actionLabel =
    primary.kind === "question"
      ? t("work.attention.summary.answer")
      : t(attentionActionKey(primary.kind))

  return (
    <section className="p-work-attention-summary" aria-label={t("work.attention.title")}>
      <div className="p-work-attention-summary__head">
        <span className="p-work-attention-summary__kind">
          {t(attentionKindLabelKey(primary.kind))}
        </span>
        <CountBadge count={attention.length} />
      </div>
      <p className="p-work-attention-summary__title">{title}</p>
      {meta === "" ? null : <p className="p-work-attention-summary__meta">{meta}</p>}
      <div className="p-work-attention-summary__actions">
        <a className="p-button p-button--secondary p-button--sm" href={attentionHref(primary)}>
          {actionLabel}
        </a>
        {expanded ? null : (
          <button
            type="button"
            className="p-button p-button--ghost p-button--sm"
            onClick={onToggle}
          >
            {t("work.attention.summary.showAll")}
          </button>
        )}
      </div>
      {summary.remaining > 0 ? (
        <p className="p-work-attention-summary__rest">
          {t("work.attention.summary.rest", {
            count: summary.remaining,
            kinds: summary.remainingKinds.map((kind) => t(attentionKindLabelKey(kind))).join(", "),
          })}
        </p>
      ) : null}
    </section>
  )
}
