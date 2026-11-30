import { useTranslation } from "react-i18next"
import { DEFAULT_RETURN_TO } from "../../auth/returnTo"
import { IntentDemo } from "./IntentDemo"

const LOGIN_HREF = `/api/auth/login?redirect=${encodeURIComponent(DEFAULT_RETURN_TO)}`

export const LandingHero = () => {
  const { t } = useTranslation()

  return (
    <section id="hero" className="p-landing__hero-section" aria-labelledby="landing-title">
      <div className="p-public__container p-landing__hero">
        <div className="p-landing__hero-copy">
          <h1 id="landing-title" className="p-landing__title">
            {t("landing.h1")}
          </h1>
          <p className="p-landing__lede">{t("landing.subtitle")}</p>
          <div className="p-landing__actions">
            <a className="p-landing__cta" href="/register">
              {t("landing.getStarted")}
            </a>
            <a className="p-landing__secondary" href={LOGIN_HREF}>
              {t("auth.signInShort")}
            </a>
          </div>
          <p className="p-landing__hint">{t("landing.earlyAccess")}</p>
        </div>
        <IntentDemo />
      </div>
    </section>
  )
}
