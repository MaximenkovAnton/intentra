import { LandingHero } from "../components/landing/LandingHero"
import { HowItWorksSection } from "../components/landing/LandingSections"
import type { HowItWorksStep } from "../components/landing/LandingSections"

const HOW_IT_WORKS_STEPS: readonly HowItWorksStep[] = [
  {
    titleKey: "landing.sections.howItWorks.steps.outcome.title",
    textKey: "landing.sections.howItWorks.steps.outcome.text",
  },
  {
    titleKey: "landing.sections.howItWorks.steps.takesOver.title",
    textKey: "landing.sections.howItWorks.steps.takesOver.text",
  },
  {
    titleKey: "landing.sections.howItWorks.steps.informed.title",
    textKey: "landing.sections.howItWorks.steps.informed.text",
  },
  {
    titleKey: "landing.sections.howItWorks.steps.result.title",
    textKey: "landing.sections.howItWorks.steps.result.text",
  },
]

export const LandingPage = () => (
  <div className="p-landing">
    <LandingHero />
    <HowItWorksSection steps={HOW_IT_WORKS_STEPS} />
  </div>
)
