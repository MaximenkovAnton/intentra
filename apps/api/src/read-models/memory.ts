import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import type {
  Claim,
  Decision,
  MemoryBundle,
  MemoryBundleQuery,
  MemoryHit,
  MemorySearchQuery,
  MemorySearchResult,
} from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { toDecisionDto } from '../dto.js';
import { decisionScope } from '../intents/decisions.js';
import { intentProjectKeys } from '../intents/scope.js';
import { decisions, projects } from '../db/schema.js';
import type { ClaimService } from '../memory/claims.js';
import type { MemorySearch } from '../memory/search.js';

const MAX_DECISIONS = 20;

export interface RecentDecisionsInput {
  readonly workspaceId?: string | null;
  readonly projectId?: string | null;
  readonly intentId?: string;
  readonly limit?: number;
}

export async function recentDecisions(
  db: Database,
  input: RecentDecisionsInput,
): Promise<readonly Decision[]> {
  const conditions = [
    decisionScope({ workspaceId: input.workspaceId ?? null, projectId: input.projectId ?? null }),
  ];
  if (input.intentId !== undefined) conditions.push(eq(decisions.intentId, input.intentId));
  const rows = await db
    .select()
    .from(decisions)
    .where(and(...conditions))
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(Math.min(input.limit ?? MAX_DECISIONS, MAX_DECISIONS));
  const scopeKeys = await intentProjectKeys(
    db,
    rows.flatMap((row) => (row.intentId === null ? [] : [row.intentId])),
  );
  return rows.map((row) =>
    toDecisionDto(row, row.intentId === null ? [] : (scopeKeys.get(row.intentId) ?? [])),
  );
}

export interface WorkspaceMemoryProject {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

export async function workspaceMemoryProjects(
  db: Database,
  workspaceId: string,
): Promise<readonly WorkspaceMemoryProject[]> {
  return db
    .select({ id: projects.id, key: projects.key, name: projects.name })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.archivedAt)))
    .orderBy(asc(projects.key));
}

export interface WorkspaceMemorySources {
  readonly claims: Pick<ClaimService, 'list'>;
  readonly search: Pick<MemorySearch, 'search'>;
}

const byNewestDecision = (left: Decision, right: Decision): number =>
  Date.parse(right.createdAt) - Date.parse(left.createdAt) || right.id.localeCompare(left.id);

const byNewestClaim = (left: Claim, right: Claim): number =>
  Date.parse(right.createdAt) - Date.parse(left.createdAt) || right.id.localeCompare(left.id);

export async function workspaceMemoryBundle(
  db: Database,
  projects: readonly WorkspaceMemoryProject[],
  sources: Pick<WorkspaceMemorySources, 'claims'>,
  query: MemoryBundleQuery,
): Promise<MemoryBundle> {
  if (projects.length === 0) return { claims: [], decisions: [] };
  const claimGroups = await Promise.all(
    projects.map((project) =>
      sources.claims.list(project.id, {
        ...(query.status === undefined ? {} : { status: query.status }),
        ...(query.intent === undefined ? {} : { intentId: query.intent }),
        limit: query.limit,
      }),
    ),
  );
  const claims = claimGroups
    .flat()
    .sort(byNewestClaim)
    .slice(0, query.limit);
  const decisionGroups = await Promise.all(
    projects.map((project) =>
      recentDecisions(db, {
        projectId: project.id,
        ...(query.intent === undefined ? {} : { intentId: query.intent }),
        limit: MAX_DECISIONS,
      }),
    ),
  );
  const recent = decisionGroups
    .flat()
    .sort(byNewestDecision)
    .slice(0, MAX_DECISIONS);
  return { claims, decisions: recent };
}

export async function workspaceMemorySearch(
  projects: readonly WorkspaceMemoryProject[],
  sources: Pick<WorkspaceMemorySources, 'search'>,
  query: MemorySearchQuery,
): Promise<MemorySearchResult> {
  if (projects.length === 0) return { items: [], degraded: false };
  const groups = await Promise.all(
    projects.map((project) =>
      sources.search.search({
        projectId: project.id,
        q: query.q,
        ...(query.kind === undefined ? {} : { kind: query.kind }),
        limit: query.limit,
      }),
    ),
  );
  const items: MemoryHit[] = groups
    .flatMap((group, index) => {
      const project = projects[index];
      if (project === undefined) return [];
      return group.items.map((hit) => ({
        ...hit,
        projectId: hit.projectId ?? project.id,
      }));
    })
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    .slice(0, query.limit);
  return { items, degraded: groups.some((group) => group.degraded) };
}
