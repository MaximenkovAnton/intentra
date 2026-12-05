import type { IntentCard } from '@intentra/contracts';
import { IntentCardSchema } from '@intentra/contracts';

const LegacyIntentCardSchema = IntentCardSchema.omit({
  kind: true,
  purpose: true,
  expectedOutcome: true,
  alternatives: true,
});

export function readStoredCard(meta: unknown): IntentCard | null {
  const current = IntentCardSchema.safeParse(meta);
  if (current.success) return current.data;
  const legacy = LegacyIntentCardSchema.safeParse(meta);
  if (!legacy.success) return null;
  return { ...legacy.data, kind: 'feature', purpose: '', expectedOutcome: '', alternatives: [] };
}
