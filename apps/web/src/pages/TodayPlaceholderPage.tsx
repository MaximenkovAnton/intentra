import { useTranslation } from "react-i18next"
import { EmptyState } from "../ui/primitives"

export const TodayPlaceholderPage = () => {
  const { t } = useTranslation()

  return (
    <section className="page" aria-labelledby="today-title">
      <header>
        <h1 id="today-title">{t("nav.today")}</h1>
        <p className="page__subtitle">{t("today.subtitle")}</p>
      </header>
      <EmptyState title={t("today.emptyTitle")} description={t("today.emptyText")} />
    </section>
  )
}
