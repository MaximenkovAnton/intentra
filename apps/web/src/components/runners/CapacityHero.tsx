import type { QueueView } from "@intentra/contracts"
import { useTranslation } from "react-i18next"
import { Badge, EmptyState, ProgressBar } from "../../ui/primitives"

export type CapacityHeroProps = {
  view: QueueView
}

const SlotMetric = ({ label, value }: { label: string; value: number }) => (
  <p className="p-screen__inline">
    <span className="p-screen__meta">{label}</span>
    <span>{value}</span>
  </p>
)

export const CapacityHero = ({ view }: CapacityHeroProps) => {
  const { t } = useTranslation()
  const { totals, runners } = view
  const paused = runners.some((runner) => runner.batchPausedAt !== null)

  return (
    <section className="p-screen__section" aria-labelledby="runners-capacity-title">
      <h2 id="runners-capacity-title" className="p-screen__section-title">
        {t("runners.capacity.title")}
      </h2>
      {runners.length === 0 ? (
        <EmptyState
          title={t("runners.capacity.emptyTitle")}
          description={t("runners.capacity.emptyText")}
        />
      ) : (
        <>
          <div className="p-screen__inline">
            <SlotMetric label={t("runners.capacity.capacity")} value={totals.capacity} />
            <SlotMetric label={t("runners.capacity.active")} value={totals.active} />
            <SlotMetric label={t("runners.capacity.queued")} value={totals.queued} />
            <SlotMetric label={t("runners.capacity.free")} value={totals.free} />
            <SlotMetric label={t("runners.capacity.reserved")} value={totals.reserved} />
          </div>
          <ProgressBar
            label={t("runners.capacity.reservedShare")}
            value={totals.reserved}
            max={totals.capacity}
            valueText={t("runners.capacity.reservedShareValue", {
              reserved: totals.reserved,
              capacity: totals.capacity,
            })}
          />
          <p className="p-screen__meta">{t("runners.capacity.legend")}</p>
          {paused ? (
            <p className="p-screen__inline">
              <Badge tone="warning">{t("runners.pause.legend")}</Badge>
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
