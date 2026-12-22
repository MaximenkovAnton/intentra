import type { Claim, ProjectSources } from '@intentra/contracts';
import { sourceContains } from './sources.js';

type ClaimProtectionView = Pick<Claim, 'intentId' | 'verifiedAt' | 'verifiedBy'>;

export function isProtectedClaim(
  claim: ClaimProtectionView,
  studyIntentIds: ReadonlySet<string>,
): boolean {
  return (
    (claim.verifiedAt !== null && claim.verifiedBy !== 'study') ||
    claim.intentId === null ||
    !studyIntentIds.has(claim.intentId)
  );
}

type ClaimSourceView = Pick<Claim, 'codeRef'>;

export function isClaimSourceOutside(
  claim: ClaimSourceView,
  sources: ProjectSources,
  missingPaths: ReadonlySet<string>,
): boolean {
  const path = claim.codeRef?.path;
  if (path === undefined) return false;
  return missingPaths.has(path) || !sourceContains(sources, path);
}
