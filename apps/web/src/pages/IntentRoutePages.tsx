import { useParams } from "@tanstack/react-router"
import { IntentAcceptanceTab } from "./IntentAcceptanceTab"
import { IntentContextTab } from "./IntentContextTab"
import { IntentExecutionTab } from "./IntentExecutionTab"
import { IntentOverviewTab } from "./IntentOverviewTab"
import { IntentShellPage } from "./IntentShellPage"
import { IntentTaskPage } from "./IntentTaskPage"

const useIntentId = (): string | undefined =>
  (useParams({ strict: false }) as { id?: string }).id

export const IntentLayoutRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentShellPage intentId={intentId} />
}

export const IntentIndexRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentOverviewTab intentId={intentId} />
}

export const IntentContextRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentContextTab intentId={intentId} />
}

export const IntentExecutionRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentExecutionTab intentId={intentId} />
}

export const IntentAcceptanceRoute = () => {
  const intentId = useIntentId()
  return intentId === undefined ? null : <IntentAcceptanceTab intentId={intentId} />
}

export const IntentTaskRoute = () => {
  const params = useParams({ strict: false }) as { id?: string; taskId?: string }
  if (params.id === undefined || params.taskId === undefined) return null
  return <IntentTaskPage intentId={params.id} taskId={params.taskId} />
}
