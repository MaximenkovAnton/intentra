import { useTranslation } from "react-i18next"
import { DEFAULT_RETURN_TO } from "../auth/returnTo"

const LOGIN_HREF = `/api/auth/login?redirect=${encodeURIComponent(DEFAULT_RETURN_TO)}`

export const RegistrationPage = () => {
  const { t } = useTranslation()

  return (
    <div className="p-public__panel">
      <h1>{t("registration.title")}</h1>
      <p className="p-public__notice" role="note">
        {t("registration.notice")}
      </p>
      <p className="p-public__lede">{t("registration.body")}</p>
      <a className="p-public__signin" href={LOGIN_HREF}>
        {t("auth.signIn")}
      </a>
      <a className="p-public__link" href="/">
        {t("registration.back")}
      </a>
    </div>
  )
}
