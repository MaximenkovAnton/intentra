import { useTranslation } from "react-i18next"
import { DEFAULT_RETURN_TO } from "../auth/returnTo"

const LOGIN_HREF = `/api/auth/login?redirect=${encodeURIComponent(DEFAULT_RETURN_TO)}`

const STEPS = [
  { titleKey: "landing.stepOneTitle", textKey: "landing.stepOneText" },
  { titleKey: "landing.stepTwoTitle", textKey: "landing.stepTwoText" },
  { titleKey: "landing.stepThreeTitle", textKey: "landing.stepThreeText" },
] as const

export const LandingPage = () => {
  const { t } = useTranslation()

  return (
    <div className="p-landing">
      <section className="p-landing__hero" aria-labelledby="landing-title">
        <h1 id="landing-title">{t("landing.h1")}</h1>
        <p className="p-landing__lede">{t("landing.subtitle")}</p>
        <div className="p-landing__actions">
          <a className="p-public__signin" href={LOGIN_HREF}>
            {t("auth.signIn")}
          </a>
          <a className="p-public__link" href="/login">
            {t("auth.loginTitle")}
          </a>
        </div>
      </section>

      <section className="p-landing__live" aria-labelledby="landing-live-title">
        <div className="p-landing__live-head">
          <h2 id="landing-live-title">{t("landing.liveTitle")}</h2>
          <span className="p-landing__live-status">{t("landing.liveStatus")}</span>
        </div>
        <p className="p-landing__live-progress">
          <span className="p-landing__live-elapsed">{t("landing.liveElapsed")}</span>
          <span>{t("landing.liveProgress")}</span>
        </p>
        <p className="p-landing__live-note">{t("landing.liveNote")}</p>
      </section>

      <section className="p-landing__steps-section" aria-labelledby="landing-steps-title">
        <h2 id="landing-steps-title">{t("landing.stepsTitle")}</h2>
        <ol className="p-landing__steps">
          {STEPS.map((step) => (
            <li key={step.titleKey} className="p-landing__step">
              <h3>{t(step.titleKey)}</h3>
              <p>{t(step.textKey)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="p-landing__trust" aria-labelledby="landing-trust-title">
        <h2 id="landing-trust-title">{t("landing.trustTitle")}</h2>
        <ul className="p-landing__trust-list">
          <li>{t("landing.trustCode")}</li>
          <li>{t("landing.trustAuth")}</li>
        </ul>
      </section>
    </div>
  )
}
