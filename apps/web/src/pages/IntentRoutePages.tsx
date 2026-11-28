import { useParams } from "@tanstack/react-router"
import { IntentBuildTab } from "./IntentBuildTab"
import { IntentCriticTab } from "./IntentCriticTab"
import { IntentEvidenceTab } from "./IntentEvidenceTab"
import { IntentMemoryTab } from "./IntentMemoryTab"
import { IntentOverviewPage } from "./IntentOverviewPage"
import { IntentPlanTab } from "./IntentPlanTab"
import { IntentShellPage } from "./IntentShellPage"
import { IntentSpecTab } from "./IntentSpecTab"

const useIntentId = (): string | undefined =>
  (useParams({ strict: false }) as { id?: string }).id

export const IntentLayoutRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentShellPage intentId={intentId} />
}

export const IntentIndexRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentOverviewPage intentId={intentId} />
}

export const IntentSpecRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentSpecTab intentId={intentId} />
}

export const IntentCriticRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentCriticTab intentId={intentId} />
}

export const IntentPlanRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentPlanTab intentId={intentId} />
}

export const IntentBuildRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentBuildTab intentId={intentId} />
}

export const IntentMemoryRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentMemoryTab intentId={intentId} />
}

export const IntentEvidenceRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentEvidenceTab intentId={intentId} />
}
