import { LandingHero } from "../components/landing/LandingHero"
import {
  FinalCtaSection,
  HowItWorksSection,
  NewWaySection,
  PlatformSection,
  ProblemSection,
  TrustSection,
} from "../components/landing/LandingSections"
import type {
  HowItWorksStep,
  PlatformLevel,
  TrustPrinciple,
} from "../components/landing/LandingSections"

const PROBLEM_POINTS = [
  "landing.sections.problem.points.tool",
  "landing.sections.problem.points.order",
  "landing.sections.problem.points.check",
  "landing.sections.problem.points.loose",
] as const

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

const LEVELS: readonly PlatformLevel[] = [
  {
    nameKey: "landing.sections.platform.levels.personal.name",
    intentKey: "landing.sections.platform.levels.personal.intent",
    outcomeKey: "landing.sections.platform.levels.personal.outcome",
  },
  {
    nameKey: "landing.sections.platform.levels.content.name",
    intentKey: "landing.sections.platform.levels.content.intent",
    outcomeKey: "landing.sections.platform.levels.content.outcome",
  },
  {
    nameKey: "landing.sections.platform.levels.teams.name",
    intentKey: "landing.sections.platform.levels.teams.intent",
    outcomeKey: "landing.sections.platform.levels.teams.outcome",
  },
  {
    nameKey: "landing.sections.platform.levels.business.name",
    intentKey: "landing.sections.platform.levels.business.intent",
    outcomeKey: "landing.sections.platform.levels.business.outcome",
  },
  {
    nameKey: "landing.sections.platform.levels.software.name",
    intentKey: "landing.sections.platform.levels.software.intent",
    outcomeKey: "landing.sections.platform.levels.software.outcome",
  },
]

const TRUST_PRINCIPLES: readonly TrustPrinciple[] = [
  {
    titleKey: "landing.sections.trust.principles.progress.title",
    textKey: "landing.sections.trust.principles.progress.text",
  },
  {
    titleKey: "landing.sections.trust.principles.control.title",
    textKey: "landing.sections.trust.principles.control.text",
  },
  {
    titleKey: "landing.sections.trust.principles.verification.title",
    textKey: "landing.sections.trust.principles.verification.text",
  },
]

export const LandingPage = () => (
  <div className="p-landing">
    <LandingHero />
    <ProblemSection points={PROBLEM_POINTS} />
    <NewWaySection />
    <HowItWorksSection steps={HOW_IT_WORKS_STEPS} />
    <PlatformSection levels={LEVELS} />
    <TrustSection principles={TRUST_PRINCIPLES} />
    <FinalCtaSection />
  </div>
)
