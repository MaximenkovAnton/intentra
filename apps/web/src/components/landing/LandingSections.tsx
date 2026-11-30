import { useTranslation } from "react-i18next"
import { Logo } from "../../ui/brand/Logo"

export type HowItWorksStep = { titleKey: string; textKey: string }
export type PlatformLevel = { nameKey: string; intentKey: string; outcomeKey: string }
export type TrustPrinciple = { titleKey: string; textKey: string }

export const ProblemSection = ({ points }: { points: readonly string[] }) => {
  const { t } = useTranslation()

  return (
    <section
      id="problem"
      className="p-landing__section"
      aria-labelledby="landing-problem-title"
    >
      <div className="p-public__container p-landing__problem">
        <div className="p-landing__problem-intro">
          <p className="p-landing__eyebrow">{t("landing.sections.problem.label")}</p>
          <h2 id="landing-problem-title" className="p-landing__section-title">
            {t("landing.sections.problem.title")}
          </h2>
          <p className="p-landing__paragraph">{t("landing.sections.problem.paragraph")}</p>
        </div>
        <ol className="p-landing__points">
          {points.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export const NewWaySection = () => {
  const { t } = useTranslation()

  return (
    <section
      id="new-way"
      className="p-landing__section p-landing__section--muted"
      aria-labelledby="landing-new-way-title"
    >
      <div className="p-public__container p-landing__new-way">
        <div className="p-landing__new-way-copy">
          <p className="p-landing__eyebrow">{t("landing.sections.newWay.label")}</p>
          <h2 id="landing-new-way-title" className="p-landing__section-title">
            {t("landing.sections.newWay.title")}
          </h2>
          <p className="p-landing__paragraph">{t("landing.sections.newWay.paragraph")}</p>
        </div>
        <ol className="p-landing__diagram">
          {(
            [
              "landing.sections.newWay.diagram.intention",
              "landing.sections.newWay.diagram.organisation",
              "landing.sections.newWay.diagram.outcome",
            ] as const
          ).map((key) => (
            <li key={key}>
              <span className="p-landing__diagram-node">{t(key)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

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

export const PlatformSection = ({ levels }: { levels: readonly PlatformLevel[] }) => {
  const { t } = useTranslation()

  return (
    <section
      id="platform"
      className="p-landing__section"
      aria-labelledby="landing-platform-title"
    >
      <div className="p-public__container">
        <div className="p-landing__platform-head">
          <h2 id="landing-platform-title" className="p-landing__section-title">
            {t("landing.sections.platform.title")}
          </h2>
          <p className="p-landing__paragraph">{t("landing.sections.platform.subtitle")}</p>
        </div>
        <ol className="p-landing__levels">
          {levels.map((level, index) => (
            <li key={level.nameKey} className="p-landing__level">
              <span className="p-landing__level-index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="p-landing__level-name">{t(level.nameKey)}</span>
              <q className="p-landing__level-intent">{t(level.intentKey)}</q>
              <span className="p-landing__level-outcome">{t(level.outcomeKey)}</span>
            </li>
          ))}
        </ol>
        <p className="p-landing__footnote">{t("landing.sections.platform.footnote")}</p>
      </div>
    </section>
  )
}

export const TrustSection = ({ principles }: { principles: readonly TrustPrinciple[] }) => {
  const { t } = useTranslation()

  return (
    <section
      id="trust"
      className="p-landing__section p-landing__section--muted"
      aria-labelledby="landing-trust-title"
    >
      <div className="p-public__container">
        <div className="p-landing__how-intro">
          <p className="p-landing__eyebrow">{t("landing.sections.trust.label")}</p>
          <h2 id="landing-trust-title" className="p-landing__section-title">
            {t("landing.sections.trust.title")}
          </h2>
        </div>
        <ol className="p-landing__principles">
          {principles.map((principle, index) => (
            <li key={principle.titleKey}>
              <span className="p-landing__principle-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{t(principle.titleKey)}</h3>
              <p>{t(principle.textKey)}</p>
            </li>
          ))}
        </ol>
        <p className="p-landing__caveat">{t("landing.sections.trust.caveat")}</p>
      </div>
    </section>
  )
}

export const FinalCtaSection = () => {
  const { t } = useTranslation()

  return (
    <section
      id="final-cta"
      className="p-landing__section p-landing__section--final"
      aria-labelledby="landing-final-title"
    >
      <div className="p-public__container p-landing__final">
        <h2 id="landing-final-title" className="p-landing__final-title">
          {t("landing.sections.finalCta.title")}
        </h2>
        <div className="p-landing__final-actions">
          <a className="p-landing__cta" href="/register">
            {t("landing.getStarted")}
          </a>
          <p className="p-landing__hint">{t("landing.earlyAccess")}</p>
        </div>
        <Logo className="p-landing__final-mark" />
      </div>
    </section>
  )
}
