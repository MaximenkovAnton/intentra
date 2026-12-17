import { useTranslation } from "react-i18next"

export type HowItWorksStep = { titleKey: string; textKey: string }

export const HowItWorksSection = ({ steps }: { steps: readonly HowItWorksStep[] }) => {
  const { t } = useTranslation()

  return (
    <section
      id="how-it-works"
      className="p-landing__section"
      aria-labelledby="landing-how-it-works-title"
    >
      <div className="p-public__container p-landing__how">
        <div className="p-landing__how-intro">
          <h2 id="landing-how-it-works-title" className="p-landing__section-title">
            {t("landing.sections.howItWorks.title")}
          </h2>
          <p className="p-landing__how-lead">{t("landing.sections.howItWorks.lead")}</p>
        </div>
        <ol className="p-landing__steps">
          {steps.map((step, index) => (
            <li key={step.titleKey} className="p-landing__step-row">
              <span className="p-landing__step-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <h3>{t(step.titleKey)}</h3>
                <p>{t(step.textKey)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
