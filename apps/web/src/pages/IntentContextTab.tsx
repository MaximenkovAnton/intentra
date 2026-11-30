import { Link } from "@tanstack/react-router"
import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import { useEvidence, useIntent } from "../api/queries"
import { useMeContext } from "../api/readModels"
import type { Decision } from "../api/types"
import { IntentMemoryBlock } from "../components/memory/IntentMemoryBlock"
import { Badge } from "../ui/primitives/Badge"
import { Skeleton } from "../ui/primitives/Skeleton"

const decisionTone = (status: Decision["status"]): "success" | "warning" | "neutral" => {
  if (status === "accepted") return "success"
  if (status === "provisional") return "warning"
  return "neutral"
}

export const IntentContextTab = ({ intentId }: { intentId: string }) => {
  const { t } = useTranslation()
  const detail = useIntent(intentId)
  const evidence = useEvidence(intentId)
  const context = useMeContext()

  if (detail.isPending) {
    return (
      <div className="p-intent-tab-surface" aria-busy="true">
        <section className="p-intent-block">
          <h2 className="p-intent-block__title">{t("intent.context.request")}</h2>
          <Skeleton lines={3} />
        </section>
      </div>
    )
  }

  if (detail.isError) {
    return (
      <div className="p-intent-tab-surface">
        <section className="p-intent-block">
          <h2 className="p-intent-block__title">{t("intent.context.request")}</h2>
          <p className="field__error" role="alert">
            {t("intent.loadError")}
          </p>
        </section>
      </div>
    )
  }

  const intent = detail.data.intent
  const card = detail.data.card
  const decisions = evidence.data?.decisions ?? []
  const me = context.data?.user
  const isCreator = me !== undefined && intent.createdBy === me.id
  const creatorName = isCreator && me !== undefined ? me.name : intent.createdBy
  const openEscalations = detail.data.openEscalations.length

  return (
    <div className="p-intent-tab-surface">
      <section className="p-intent-block" aria-labelledby="intent-context-request-title">
        <h2 id="intent-context-request-title" className="p-intent-block__title">
          {t("intent.context.request")}
        </h2>
        <blockquote>{intent.statement}</blockquote>
      </section>
      <section className="p-intent-block" aria-labelledby="intent-context-result-title">
        <h2 id="intent-context-result-title" className="p-intent-block__title">
          {t("intent.context.result")}
        </h2>
        {card === null ? (
          <p className="muted">{t("intent.context.empty")}</p>
        ) : (
          <>
            <p>{card.objective}</p>
            <h3 className="p-screen__section-title">{t("intent.office.successSignals")}</h3>
            <ul>
              {card.successSignals.map((signal) => (
                <li key={signal}>{signal}</li>
              ))}
            </ul>
          </>
        )}
      </section>
      {card === null ? null : (
        <section className="p-intent-block" aria-labelledby="intent-context-bounds-title">
          <h2 id="intent-context-bounds-title" className="p-intent-block__title">
            {t("intent.context.bounds")}
          </h2>
          <div className="p-screen__grid">
            <div>
              <h3 className="p-screen__section-title">{t("intent.context.inScope")}</h3>
              <ul>
                {card.inScope.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="p-screen__section-title">{t("intent.context.outOfScope")}</h3>
              <ul>
                {card.outOfScope.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
      <section className="p-intent-block" aria-labelledby="intent-context-clarifications-title">
        <h2 id="intent-context-clarifications-title" className="p-intent-block__title">
          {t("intent.context.clarifications")}
        </h2>
        <h3 className="p-screen__section-title">{t("intent.context.decisions")}</h3>
        {evidence.isPending ? <Skeleton lines={2} /> : null}
        {evidence.isError ? (
          <p className="field__error" role="alert">
            {t("intent.overview.blockError")}
          </p>
        ) : null}
        {evidence.data !== undefined ? (
          decisions.length === 0 ? (
            <p className="muted">{t("common.notAvailable")}</p>
          ) : (
            <dl className="facts">
              {decisions.map((decision) => (
                <Fragment key={decision.id}>
                  <dt>{decision.question}</dt>
                  <dd>
                    <span>{decision.answer}</span>{" "}
                    <Badge tone={decisionTone(decision.status)}>
                      {t(`intent.office.decisionStatuses.${decision.status}`)}
                    </Badge>
                  </dd>
                </Fragment>
              ))}
            </dl>
          )
        ) : null}
        {openEscalations === 0 ? null : (
          <Link
            className="p-intent-block__link"
            to="/intents/$id"
            params={{ id: intentId }}
          >
            {t("intent.office.escalationsTitle")} · {openEscalations}
          </Link>
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="intent-context-memory-title">
        <h2 id="intent-context-memory-title" className="p-intent-block__title">
          {t("intent.context.memory")}
        </h2>
        <IntentMemoryBlock intentId={intentId} />
      </section>
      <section className="p-intent-block" aria-labelledby="intent-context-participants-title">
        <h2 id="intent-context-participants-title" className="p-intent-block__title">
          {t("intent.context.participants")}
        </h2>
        <dl className="facts">
          <dt>{t("intent.context.creator")}</dt>
          <dd>
            <span>{creatorName}</span>{" "}
            {isCreator ? <Badge tone="info">{t("intent.context.you")}</Badge> : null}
          </dd>
        </dl>
        <p className="muted">{t("intent.context.participantsGap")}</p>
      </section>
    </div>
  )
}
