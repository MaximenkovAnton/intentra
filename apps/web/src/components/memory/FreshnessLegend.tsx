import { useTranslation } from "react-i18next"
import { Badge } from "../../ui/primitives"
import { claimTone } from "../../ui/status"

const LEGEND_STATUSES = ["fresh", "stale", "unverified"] as const

export const FreshnessLegend = () => {
  const { t } = useTranslation()

  return (
    <section className="p-memory-legend" aria-labelledby="memory-legend-title">
      <h2 id="memory-legend-title" className="p-memory__section-title">
        {t("memory.legend.title")}
      </h2>
      <ul className="p-memory-legend__list">
        {LEGEND_STATUSES.map((status) => (
          <li key={status} className="p-memory-legend__item">
            <Badge tone={claimTone(status)}>{t(`memory.statuses.${status}`)}</Badge>
            <span>{t(`memory.legend.${status}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
