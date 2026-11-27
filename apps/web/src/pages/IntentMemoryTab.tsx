import { IntentMemoryBlock } from "../components/memory/IntentMemoryBlock"

export const IntentMemoryTab = ({ intentId }: { intentId: string }) => (
  <IntentMemoryBlock intentId={intentId} />
)
