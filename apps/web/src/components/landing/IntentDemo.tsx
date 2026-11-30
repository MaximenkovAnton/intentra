import { useTranslation } from "react-i18next"
import { Logo } from "../../ui/brand/Logo"

const DEMO_STEPS = [
  { titleKey: "landing.demo.steps.outcome.title", status: "done" },
  { titleKey: "landing.demo.steps.work.title", status: "done" },
  { titleKey: "landing.demo.steps.build.title", status: "progress" },
  { titleKey: "landing.demo.steps.result.title", status: "queued" },
] as const

const DEMO_CHECKS = [
  "landing.demo.checks.one",
  "landing.demo.checks.two",
  "landing.demo.checks.three",
] as const

type DemoStatus = (typeof DEMO_STEPS)[number]["status"]

const STATUS_KEYS: Record<DemoStatus, string> = {
  done: "landing.demo.statuses.done",
  progress: "landing.demo.statuses.progress",
  queued: "landing.demo.statuses.queued",
}

export const IntentDemo = () => {
  const { t } = useTranslation()

  return (
    <figure
      className="p-landing-demo"
      aria-label={t("landing.demo.label")}
      aria-describedby="landing-demo-description"
    >
      <div className="p-landing-demo__window">
        <div className="p-landing-demo__header">
          <span className="p-landing-demo__brand">
            <Logo className="p-landing-demo__mark" />
            {t("app.name")}
          </span>
          <span className="p-landing-demo__chip">{t("landing.demo.chip")}</span>
        </div>
        <div className="p-landing-demo__body">
          <div className="p-landing-demo__work">
            <p className="p-landing-demo__intent">{t("landing.demo.intent")}</p>
            <p className="p-landing-demo__organised">{t("landing.demo.organised")}</p>
            <ol className="p-landing-demo__steps">
              {DEMO_STEPS.map((step) => (
                <li
                  key={step.titleKey}
                  className={`p-landing-demo__step p-landing-demo__step--${step.status}`}
                >
                  <span className="p-landing-demo__step-title">{t(step.titleKey)}</span>
                  <span className="p-landing-demo__status">{t(STATUS_KEYS[step.status])}</span>
                  {step.status === "progress" ? (
                    <span className="p-landing-demo__progress" aria-hidden="true">
                      <span className="p-landing-demo__progress-fill" />
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
          <div className="p-landing-demo__result">
            <h3 className="p-landing-demo__result-title">{t("landing.demo.resultTitle")}</h3>
            <ul className="p-landing-demo__checks">
              {DEMO_CHECKS.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <p id="landing-demo-description" className="p-visually-hidden">
        {t("landing.demo.description")}
      </p>
    </figure>
  )
}
