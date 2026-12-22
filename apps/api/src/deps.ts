import type { Pool } from 'pg';
import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from './config.js';
import type { Database } from './db/client.js';
import type { OidcService } from './auth/oidc.js';
import type { EventBus } from './events/bus.js';
import type { MemoryApi } from './memory/index.js';
import type { Channels } from './channels/service.js';
import type { ReleaseService } from './services/releases.js';
import type { ReleaseArtifacts } from './services/release-artifacts.js';
import type { StudyClaimsClient } from './study/claims-client.js';
import type { SkillSourceFetcher } from './agents/skill-source.js';

export interface BaseDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly pool: Pool;
  readonly logger: FastifyBaseLogger;
  readonly oidc: OidcService | null;
  readonly events: EventBus;
  readonly memory: MemoryApi;
  readonly releases: ReleaseService;
  readonly releaseArtifacts: ReleaseArtifacts;
  readonly skillSource: SkillSourceFetcher;
  readonly now: () => Date;
  readonly studyClaims?: StudyClaimsClient;
  readonly sseHeartbeatMs?: number;
}

export interface AppDeps extends BaseDeps {
  readonly channels: Channels;
  readonly studyClaims: StudyClaimsClient;
}
