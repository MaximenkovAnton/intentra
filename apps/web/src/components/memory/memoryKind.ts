const KIND_KEYS: Readonly<Record<string, string>> = {
  intent: "memory.kind.intent",
  spec: "memory.kind.spec",
  ac: "memory.kind.ac",
  decision: "memory.kind.decision",
  escalation: "memory.kind.escalation",
  episode: "memory.kind.episode",
  finding: "memory.kind.finding",
  rule: "memory.kind.rule",
  fact: "memory.kind.fact",
  capability: "memory.kind.capability",
  trap: "memory.kind.rule",
  claim: "memory.kind.fact",
}

export const memoryKindKey = (kind: string): string => KIND_KEYS[kind] ?? "memory.kind.other"
