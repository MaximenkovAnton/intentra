import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { WorkHealth } from "@intentra/contracts"
import { formatDateTime } from "../../i18n/format"
import { Button } from "../../ui/primitives/Button"

type SystemHealthProps = {
  health: WorkHealth
  generatedAt: string
  onRefresh: () => void
}

export const SystemHealth = ({ health, generatedAt, onRefresh }: SystemHealthProps) => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const results = health.results
  const runners = health.runners

  return (
    <section className="p-work-health" aria-labelledby="work-health-title">
      <div className="p-work-health__head">
        <h2 id="work-health-title" className="p-work-health__title">
          {t("work.health.title")}
        </h2>
        <Button variant="ghost" size="sm" onClick={onRefresh}>
          {t("work.health.refresh")}
        </Button>
      </div>
      <div className="p-work-health__block">
        <h3 className="p-work-health__label">{t("work.health.results")}</h3>
        {results.length === 0 ? (
          <p className="p-work-health__empty">{t("work.health.empty")}</p>
        ) : (
          <ul className="p-work-health__list">
            {results.map((row) => (
              <li key={row.id}>
                <Link className="p-work-health__result" to="/intents/$id" params={{ id: row.id }}>
                  {row.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="p-work-health__block">
        <h3 className="p-work-health__label">{t("work.health.checks")}</h3>
        <p className="p-work-health__value">
          {t("work.health.checksValue", {
            passed: health.checks.passed,
            failed: health.checks.failed,
          })}
        </p>
      </div>
      <div className="p-work-health__block">
        <ul className="p-work-health__list">
          {runners.map((row) => (
            <li key={row.projectKey} className="p-work-health__runner">
              {t("work.health.runner", {
                project: row.projectKey,
                online: row.online,
                total: row.total,
              })}
            </li>
          ))}
        </ul>
      </div>
      <p className="p-work-health__asof">
        <time dateTime={generatedAt}>
          {t("work.health.asOf", { time: formatDateTime(generatedAt, locale) })}
        </time>
      </p>
    </section>
  )
}
