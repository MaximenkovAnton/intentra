import { useTranslation } from "react-i18next"
import { sanitizeReturnTo } from "../auth/returnTo"

export const LoginPage = ({ returnTo }: { returnTo?: string }) => {
  const { t } = useTranslation()
  const target = sanitizeReturnTo(returnTo)

  return (
    <div className="p-public__panel">
      <h1>{t("auth.loginTitle")}</h1>
      <p className="p-public__lede">{t("auth.loginSubtitle")}</p>
      <a
        className="p-public__signin"
        href={`/api/auth/login?redirect=${encodeURIComponent(target)}`}
      >
        {t("auth.signIn")}
      </a>
      <p className="p-public__hint">{t("auth.loginHint")}</p>
      <p className="p-public__hint">{t("auth.providerNote")}</p>
    </div>
  )
}
