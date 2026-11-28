import { useTranslation } from "react-i18next"
import { useIntentMemory } from "../../api/queries"
import { Skeleton } from "../../ui/primitives"
import { ClaimList, DecisionList } from "./ClaimList"

export type IntentMemoryBlockProps = {
  intentId: string
}

export const IntentMemoryBlock = ({ intentId }: IntentMemoryBlockProps) => {
  const { t } = useTranslation()
  const memory = useIntentMemory(intentId)

  if (memory.isPending) {
    return (
      <div role="status" className="p-memory__loading">
        <span className="p-memory__muted">{t("common.loading")}</span>
        <Skeleton lines={3} />
      </div>
    )
  }

  if (memory.isError) {
    return (
      <p className="p-field__error" role="alert">
        {t("memory.loadError")}
      </p>
    )
  }

  return (
    <div className="p-memory-intent">
      <section aria-labelledby="memory-intent-claims">
        <h2 id="memory-intent-claims" className="p-memory__section-title">
          {t("memory.claimsTitle")}
        </h2>
        <ClaimList claims={memory.data.claims} />
      </section>
      <section aria-labelledby="memory-intent-decisions">
        <h2 id="memory-intent-decisions" className="p-memory__section-title">
          {t("memory.decisionsTitle")}
        </h2>
        <DecisionList decisions={memory.data.decisions} />
      </section>
    </div>
  )
}
