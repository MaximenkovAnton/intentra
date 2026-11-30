import type { ContextPack, ContextPackQuery } from '@intentra/contracts';

// The memory layer owns the byte budget (`apps/api/src/memory/context-pack.ts`); a prompt renders
// the pack it is given and never re-truncates it.
export const CONTEXT_PACK_MAX_BYTES = 3_072;

export type { ContextPack };

export interface MemoryContext {
  buildContextPack(input: ContextPackQuery): Promise<ContextPack>;
}

export const EMPTY_CONTEXT_PACK: ContextPack = {
  text: '',
  bytes: 0,
  degraded: false,
  version: 1,
};

export const emptyMemoryContext: MemoryContext = {
  buildContextPack: async () => EMPTY_CONTEXT_PACK,
};

export const renderContextPack = (pack: ContextPack): string => pack.text;
