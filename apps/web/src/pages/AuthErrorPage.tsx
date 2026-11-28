import { useTranslation } from "react-i18next"
import { DEFAULT_RETURN_TO } from "../auth/returnTo"

const RETRY_HREF = `/api/auth/login?redirect=${encodeURIComponent(DEFAULT_RETURN_TO)}`

export const AuthErrorPage = ({ errorCode }: { errorCode: string | undefined }) => {
  const { t } = useTranslation()
  const message =
    errorCode === undefined
      ? t("auth.error.UNKNOWN")
      : t(`auth.error.${errorCode}`, { defaultValue: t("auth.error.UNKNOWN") })

  return (
    <div className="p-public__panel">
      <h1>{t("auth.errorTitle")}</h1>
      <p role="alert">{message}</p>
      <a className="p-public__signin" href={RETRY_HREF}>
        {t("auth.errorRetry")}
      </a>
      <a className="p-public__link" href="/login">
        {t("auth.errorBack")}
      </a>
    </div>
  )
}
