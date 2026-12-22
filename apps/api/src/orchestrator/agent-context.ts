import type { FastifyBaseLogger } from 'fastify';
import type { JobPayload } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { renderAgentSection } from '../agents/prompt.js';
import { resolveAgent, type AgentLookup, type ResolveAgentInput } from '../agents/resolve.js';

export interface AgentContextDeps {
  readonly db: Database;
  readonly logger: FastifyBaseLogger;
}

export type JobAgentPayload = Pick<JobPayload, 'agent' | 'skills'>;

export interface JobAgentContext {
  readonly agentSection: string;
  readonly payload: JobAgentPayload;
}

export const EMPTY_AGENT_CONTEXT: JobAgentContext = { agentSection: '', payload: {} };

export async function resolveAgentContext(
  db: AgentLookup,
  input: ResolveAgentInput,
): Promise<JobAgentContext> {
  const resolved = await resolveAgent(db, input);
  if (resolved.agent === null) return EMPTY_AGENT_CONTEXT;
  return {
    agentSection: renderAgentSection(resolved.agent, resolved.skills),
    payload: {
      agent: { slug: resolved.agent.slug, title: resolved.agent.title },
      ...(resolved.skills.length === 0 ? {} : { skills: resolved.skills }),
    },
  };
}

export async function resolveJobAgent(
  deps: AgentContextDeps,
  input: ResolveAgentInput,
): Promise<JobAgentContext> {
  try {
    return await resolveAgentContext(deps.db, input);
  } catch (error: unknown) {
    deps.logger.warn(
      { err: error, stage: input.stage, stack: input.stack, lens: input.lens },
      'agent catalogue lookup failed; creating the job without an agent',
    );
    return EMPTY_AGENT_CONTEXT;
  }
}

export function withJobAgent(payload: JobPayload, context: JobAgentContext): JobPayload {
  const { agent: _agent, skills: _skills, ...rest } = payload;
  return { ...rest, ...context.payload };
}
