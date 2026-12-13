# 2026-12-13: Invitation revocation

## Status

Status: accepted

## Context

`workspace_invitations` issues email-bound or link invitations that stay valid for seven days
(`apps/api/src/workspaces/invitations.ts`). The owner sees a pending row and can remove a member,
but cannot cancel a link that leaked or reached the wrong person: the row carries no revocation
state, so the token stays valid until it expires or is accepted.

Revoking an accepted invitation would take back earned membership, and un-revoking would make a
leaked token live again. Both stay out of scope.

## Decision

**D1. The owner revokes through `DELETE /api/workspaces/{key}/invitations/{id}`.** The route guards
`workspaceAccess('owner')`, answers `204`, and writes the `workspace.invite.revoke` audit entry
with the invitation id and no token. A viewer or editor gets `403`.

**D2. The row carries the revocation.** `workspace_invitations` gains `revoked_at` (nullable
`timestamptz`) and `revoked_by` (nullable `uuid` referencing `users.id` with `ON DELETE SET NULL`).
The migration is additive and replay-safe. The list reports `status: "revoked"` and `revokedAt`.

**D3. A repeat revoke is a no-op.** A second revoke of the same pending invitation answers `204`
and writes no second audit entry. An accepted invitation answers `409`: revocation never removes a
member.

**D4. The revoked token answers 404 on accept.** The accept path checks `revoked_at` before the
email and expiry checks and returns the same `404` body as an unknown or expired token, so the
answer does not confirm that the token existed.

## Consequences

- A leaked link stops working the moment the owner revokes it; the accepter sees the ordinary
  invalid-link message.
- `packages/contracts` exposes `revoked` in `InvitationStatusSchema` and `revokedAt` in
  `InvitationSchema`; the session-authenticated OpenAPI operation count moves from 92 to 93.
- `apps/web/src/pages/WorkspaceSettingsPage.tsx` offers Revoke on pending rows and shows the
  revoked status. The CLI verb arrives with `v3-cli-workspace`.
- Rows written before the migration read `revoked_at = NULL` and behave as before. The rollback
  `apps/api/drizzle/rollback/0020_invitation_revocation_down.sql` drops both columns.
- The actor columns `invited_by`, `accepted_by` and `revoked_by` stay unindexed on purpose. No query
  filters or sorts by them and no API path deletes a user, so the `ON DELETE SET NULL` check scans a
  table that holds one row per invitation. Add an index when user deletion or actor filtering
  appears.
