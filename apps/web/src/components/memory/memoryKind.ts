const KIND_KEYS: Readonly<Record<string, string>> = {
  intent: "memory.kind.intent",
  spec: "memory.kind.spec",
  ac: "memory.kind.ac",
  decision: "memory.kind.decision",
  escalation: "memory.kind.escalation",
  episode: "memory.kind.episode",
  finding: "memory.kind.finding",
  trap: "memory.kind.trap",
  capability: "memory.kind.capability",
  claim: "memory.kind.claim",
}

export const memoryKindKey = (kind: string): string => KIND_KEYS[kind] ?? "memory.kind.other"
