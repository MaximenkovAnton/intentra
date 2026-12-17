# 2026-12-08: Project study and memory refresh

Status: accepted

## Context

A new project starts with empty memory. Claims fill only when another stage happens to record
one, and an editor has no way to refresh project memory from the repository. Repository sources
need a stable source set, repeat runs must update claims by key instead of adding duplicate rows,
and claims that a human or another workflow verified must keep their state.

## Decision

A project gets one study intent at creation. The `study` workflow has the stages `research`,
`review` and `accept`, with no intake. The intent card is prefilled as `research` with no open
questions, and the research job runs once per study intent. Only a runner bound to the project
receives the job. One study run starts at most one agent session.

A project source set is a list of repository file or directory paths. A project with a
repository and no stored set resolves to the whole repository. A project with an empty stored
set or no repository resolves to an empty set. A file belongs to the set when its path equals a
selected file path or lies under a selected directory path. The set lives in the project record
and is edited from the memory page.

The study agent returns `job.result.study`, which the centre parses with `StudyResultSchema`.
A missing or invalid result, a present `reason`, zero claims, a claim path outside the source
set or a claim path listed in `missingPaths` fails the run with a reason. The centre snapshots
every project claim with `memory.claims.listAll(projectId)`, resolves the claim intent workflows
in one query, and validates the result against the source set stored on the intent at creation
in a `study_sources` artifact.

The study writes claims through the existing internal claims API with `MEMORY_INTERNAL_TOKEN`.
`HttpStudyClaimsClient` posts to `POST /api/internal/memory/claims` and
`POST /api/internal/memory/claims/:id/validate` through `INTERNAL_API_URL`, which defaults to
`http://127.0.0.1:${PORT}`. It maps a 409 protected-claim conflict to a skipped write, validates
every response with `ClaimSchema`, times out after 10 s, and throws `StudyClaimsError` with a safe
reason on a missing token, 401, another non-2xx response or a network error. The token never appears in a message or log. Claim creation upserts
on project and key, so a repeat run updates an existing key and creates no second row.

A claim is protected when `verifiedAt` is set and `verifiedBy` is not `study`, when `intentId` is
null, or when its intent workflow is not `study`. Drafts whose key belongs to a protected claim
are skipped. Every other draft is written. The claim store locks the claim row and checks
protection atomically on study creates and stale updates, rejecting a concurrent study overwrite
or stale mark once a claim is protected; the claims client maps that 409 to a skipped write, so a
claim verified between the snapshot and the write is skipped instead of overwritten. Every
unprotected claim that the run did not rewrite and whose `codeRef.path` is outside the source set
or listed in `missingPaths` is marked stale, except a claim that is already stale. The stale call
uses the job commit or `study:<intentId>`.

The run writes a `study` artifact with the summary, written keys, skipped protected keys, stale
keys, source set, commit and branch. Review is deterministic and uses no agent session. The
orchestrator finishes the research job and stage, opens a `review` stage, reloads the protected
claims and compares statement, status, `verifiedBy` and `verifiedAt`, then reloads the written
claims and checks `intentId`, key, statement and a `codeRef` path inside the source set. A passing
check finishes the review as succeeded and moves the intent to `awaiting_acceptance` for a human
decision. It notifies acceptance through `notifyVerifyOutcome`. A failed check finishes the
review as failed with the reason.

A failed study result finishes the job and research stage as failed with the reason and is not
retried. A study job that ends failed fails the research stage immediately and is not retried;
a requeue fails the stage only when the conditional job transition commits. A study intent that waits for a runner stays queued and writes no claim.
Project creation still returns success when claim writes are rejected or no runner is online.
A refresh creates a new study intent over the saved source set.

## Consequences

A new project spends one research job and one agent session when a bound runner is online. Every
refresh adds a study intent that a human accepts or rejects. Claims can be refreshed without
duplicate rows, and protected claims stay stable across runs. Claim writes depend on the internal
claims API and its token; when the token is missing or the endpoint rejects the write, the study
fails with a safe reason and the project still exists. The deterministic review cannot judge
claim accuracy; it checks persistence, protection and source membership. The review stage has no
job row for a study intent.

## Rejected alternatives

- Run the study when the first runner connects: project creation would show an empty, unexplained
  memory page until a runner appears.
- Write claims directly to Postgres from the orchestrator: this bypasses the internal claims API,
  its token boundary and its events.
- Overwrite every claim on each run: this would erase claims verified by a human or another
  workflow.
- Add an agent review job for a study: a second agent session per run adds cost without checking
  the deterministic persistence and protection rules.
- Keep a separate claim table for study results: the existing `memory_claims` table already
  upserts by project and key.
- Retry a failed study job: a failed study is reported at once so the memory page shows the
  reason instead of hiding it behind retries.

## Rollback

Remove the study seed call from project creation and the study branch in `onResearchResult`.
Stop passing `studyClaims` through the orchestrator dependencies, and remove `INTERNAL_API_URL`
from deployment configuration. Existing `study` intents remain readable as ordinary intents, and
existing claims remain in `memory_claims`. A rollback does not delete claims or project source
sets.
