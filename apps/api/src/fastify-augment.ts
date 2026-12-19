import type { IntentRow, ProjectRow, RunnerRow, WorkspaceRow } from './db/schema.js';
import type { AuthUser } from './auth/session.js';
import type { Orchestrator } from './orchestrator/service.js';
import type { Channels } from './channels/service.js';
import type { ProjectRole } from '@intentra/contracts';

declare module 'fastify' {
  interface FastifyInstance {
    orchestrator: Orchestrator;
    channels: Channels;
  }

  interface FastifyRequest {
    user: AuthUser | null;
    authToken: string | null;
    authKind: 'cookie' | 'bearer' | null;
    project: ProjectRow | null;
    intent: IntentRow | null;
    runner: RunnerRow | null;
    workspace: WorkspaceRow | null;
    workspaceRole: ProjectRole | null;
  }
}
