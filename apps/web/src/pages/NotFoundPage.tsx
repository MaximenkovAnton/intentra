import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

export const NotFoundPage = () => {
  const { t } = useTranslation()

  return (
    <div className="p-public__panel">
      <h1>{t("notFound.title")}</h1>
      <p className="p-public__lede">{t("notFound.text")}</p>
      <Link className="p-public__link" to="/projects">
        {t("notFound.back")}
      </Link>
    </div>
  )
}
