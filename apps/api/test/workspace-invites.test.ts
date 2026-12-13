import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { pino, type Logger } from 'pino';
import type { ProjectRole } from '@intentra/contracts';
import {
  addWorkspaceMember,
  authCookie,
  createHarness,
  hasDatabase,
  resetDatabase,
  seedSession,
  seedProjectInWorkspace,
  seedUser,
  seedWorkspace,
  sha256,
  type Harness,
} from './harness.js';
import { auditLog, workspaceInvitations, workspaceMembers } from '../src/db/schema.js';
import type { EmailMessage, EmailTransport } from '../src/channels/transports.js';

const CLOCK = new Date('2026-12-11T12:00:00.000Z');
const PUBLIC_URL = 'http://localhost:5173';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const capturingLogger = (lines: string[]): Logger =>
  pino({ level: 'debug' }, {
    write(line: string): void {
      lines.push(line);
    },
  });

const SMTP_ENV = {
  SMTP_URL: 'smtp://mail.example.com:25',
  EMAIL_FROM: 'intentra@example.com',
  EMAIL_UNSUBSCRIBE_SECRET: 'invite-unsubscribe-secret-0123456789abcdef',
};

interface InvitationBody {
  readonly id: string;
  readonly email: string | null;
  readonly role: ProjectRole;
  readonly status: 'pending' | 'accepted' | 'expired' | 'revoked';
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly acceptedAt: string | null;
  readonly revokedAt: string | null;
}

interface InvitationResultBody {
  readonly invitation: InvitationBody;
  readonly token: string;
  readonly link: string;
  readonly emailSent: boolean;
}

interface InvitationListBody {
  readonly items: readonly InvitationBody[];
}

interface WorkspaceRefBody {
  readonly key: string;
  readonly name: string;
  readonly role: ProjectRole;
  readonly projectCount: number;
}

class RecordingEmail implements EmailTransport {
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<{ status: number }> {
    this.messages.push(message);
    return { status: 200 };
  }
}

class FailingEmail implements EmailTransport {
  attempts = 0;
  readonly messages: EmailMessage[] = [];

  async send(_message: EmailMessage): Promise<{ status: number }> {
    this.attempts += 1;
    throw new Error('smtp unavailable');
  }
}

const membershipsOf = (harness: Harness, workspaceId: string, userId: string) =>
  harness.db
    .select()
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));

const accept = (harness: Harness, headers: { cookie: string; origin: string }, token: string) =>
  harness.app.inject({
    method: 'POST',
    url: '/api/invitations/accept',
    headers,
    payload: { token },
  });

const createInvitation = (
  harness: Harness,
  headers: { cookie: string; origin: string },
  payload: { email: string | null; role: ProjectRole },
) =>
  harness.app.inject({
    method: 'POST',
    url: '/api/workspaces/demo-ws/invitations',
    headers,
    payload,
  });

const revoke = (
  harness: Harness,
  headers: { cookie: string; origin: string },
  id: string,
) =>
  harness.app.inject({
    method: 'DELETE',
    url: `/api/workspaces/demo-ws/invitations/${id}`,
    headers,
  });

describe.skipIf(!hasDatabase)('workspace invitations', () => {
  it('invites an email, hashes the token and emails the fragment link', async () => {
    const logLines: string[] = [];
    const email = new RecordingEmail();
    const harness = await createHarness(SMTP_ENV, {
      now: () => CLOCK,
      channels: { email },
      logger: capturingLogger(logLines),
    });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const headers = authCookie(await seedSession(harness.db, owner.id));

      logLines.length = 0;
      const response = await createInvitation(harness, headers, {
        email: 'ada@example.com',
        role: 'editor',
      });

      expect(response.statusCode).toBe(201);
      const body = response.json<InvitationResultBody>();
      expect(body.emailSent).toBe(true);
      expect(body.invitation).toMatchObject({
        email: 'ada@example.com',
        role: 'editor',
        status: 'pending',
        acceptedAt: null,
      });
      expect(body.invitation.expiresAt).toBe(new Date(CLOCK.getTime() + SEVEN_DAYS_MS).toISOString());
      expect(body.link).toBe(`${PUBLIC_URL}/invite#${body.token}`);

      const url = new URL(body.link);
      expect(url.pathname).toBe('/invite');
      expect(url.hash).toBe(`#${body.token}`);

      const invitations = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.workspaceId, workspace.id));
      expect(invitations).toHaveLength(1);
      const invitation = invitations[0];
      expect(invitation).toBeDefined();
      if (invitation === undefined) throw new Error('invitation seed failed');
      expect(invitation.tokenHash).toBe(sha256(body.token));
      expect(invitation.tokenHash).not.toBe(body.token);
      expect(invitation.acceptedAt).toBeNull();
      expect(invitation.expiresAt.toISOString()).toBe(
        new Date(CLOCK.getTime() + SEVEN_DAYS_MS).toISOString(),
      );

      expect(email.messages).toHaveLength(1);
      const message = email.messages[0];
      expect(message).toBeDefined();
      if (message === undefined) throw new Error('email seed failed');
      expect(message.to).toBe('ada@example.com');
      expect(message.text).toContain('/invite#');
      expect(message.text).toContain(`${PUBLIC_URL}/invite#${body.token}`);

      const audits = await harness.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, 'workspace.invite.create'));
      expect(audits).toHaveLength(1);
      expect(audits[0]?.target).toBe('demo-ws');
      expect(JSON.stringify(audits[0])).not.toContain(body.token);

      expect(logLines.some((line) => line.includes('request completed'))).toBe(true);
      expect(logLines.filter((line) => line.includes(body.token))).toEqual([]);

      const listed = await harness.app.inject({
        method: 'GET',
        url: '/api/workspaces/demo-ws/invitations',
        headers,
      });
      expect(listed.statusCode).toBe(200);
      const listBody = listed.json<InvitationListBody>();
      expect(listBody.items).toHaveLength(1);
      expect(JSON.stringify(listBody)).not.toContain(body.token);
      expect(JSON.stringify(listBody)).not.toContain('/invite#');
    } finally {
      await harness.close();
    }
  });

  it('creates a link invitation and reports an unconfigured or failing transport', async () => {
    const recording = new RecordingEmail();
    const unconfigured = await createHarness({}, { now: () => CLOCK, channels: { email: recording } });
    try {
      await resetDatabase(unconfigured.db);
      const owner = await seedUser(unconfigured.db, { email: 'owner@example.com', name: 'Owner' });
      const ada = await seedUser(unconfigured.db, { email: 'ada@example.com', name: 'Ada' });
      const workspace = await seedWorkspace(unconfigured.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(unconfigured.db, workspace.id, owner.id, 'owner');
      const ownerHeaders = authCookie(await seedSession(unconfigured.db, owner.id));

      const link = await createInvitation(unconfigured, ownerHeaders, { email: null, role: 'editor' });
      expect(link.statusCode).toBe(201);
      const linkBody = link.json<InvitationResultBody>();
      expect(linkBody.invitation.email).toBeNull();
      expect(linkBody.emailSent).toBe(false);
      expect(linkBody.link).toBe(`${PUBLIC_URL}/invite#${linkBody.token}`);
      expect(recording.messages).toHaveLength(0);

      const unconfiguredEmail = await createInvitation(unconfigured, ownerHeaders, {
        email: 'ada@example.com',
        role: 'editor',
      });
      expect(unconfiguredEmail.statusCode).toBe(201);
      expect(unconfiguredEmail.json<InvitationResultBody>().emailSent).toBe(false);
      expect(recording.messages).toHaveLength(0);

      const adaHeaders = authCookie(await seedSession(unconfigured.db, ada.id));
      const accepted = await accept(unconfigured, adaHeaders, linkBody.token);
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json<WorkspaceRefBody>()).toEqual({
        key: 'demo-ws',
        name: 'Demo',
        role: 'editor',
        projectCount: 0,
      });
      const adaRows = await membershipsOf(unconfigured, workspace.id, ada.id);
      expect(adaRows).toHaveLength(1);
      expect(adaRows[0]?.role).toBe('editor');
    } finally {
      await unconfigured.close();
    }

    const failing = new FailingEmail();
    const configured = await createHarness(SMTP_ENV, { now: () => CLOCK, channels: { email: failing } });
    try {
      await resetDatabase(configured.db);
      const owner = await seedUser(configured.db, { email: 'owner@example.com', name: 'Owner' });
      const workspace = await seedWorkspace(configured.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(configured.db, workspace.id, owner.id, 'owner');
      const headers = authCookie(await seedSession(configured.db, owner.id));

      const response = await createInvitation(configured, headers, {
        email: 'invitee@example.com',
        role: 'editor',
      });
      expect(response.statusCode).toBe(201);
      expect(response.json<InvitationResultBody>().emailSent).toBe(false);
      expect(failing.attempts).toBe(1);
      expect(failing.messages).toHaveLength(0);
    } finally {
      await configured.close();
    }
  });

  it('refuses a fresh link for an existing member and never promotes', async () => {
    const harness = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const viewer = await seedUser(harness.db, { email: 'viewer@example.com', name: 'Viewer' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
      const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));
      const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));

      const link = await createInvitation(harness, ownerHeaders, { email: null, role: 'editor' });
      expect(link.statusCode).toBe(201);
      const linkBody = link.json<InvitationResultBody>();

      const conflict = await accept(harness, viewerHeaders, linkBody.token);
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json()).toMatchObject({ code: 'CONFLICT' });
      const viewerRows = await membershipsOf(harness, workspace.id, viewer.id);
      expect(viewerRows).toHaveLength(1);
      expect(viewerRows[0]?.role).toBe('viewer');
      const [pending] = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.id, linkBody.invitation.id));
      expect(pending?.acceptedAt).toBeNull();
      expect(pending?.acceptedBy).toBeNull();
    } finally {
      await harness.close();
    }
  });

  it("treats the same member's repeat accept as an idempotent no-op", async () => {
    const harness = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const ada = await seedUser(harness.db, { email: 'ada@example.com', name: 'Ada' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));
      const adaHeaders = authCookie(await seedSession(harness.db, ada.id));

      const invitation = await createInvitation(harness, ownerHeaders, {
        email: 'ada@example.com',
        role: 'editor',
      });
      expect(invitation.statusCode).toBe(201);
      const invited = invitation.json<InvitationResultBody>();

      const first = await accept(harness, adaHeaders, invited.token);
      expect(first.statusCode).toBe(200);
      expect(first.json<WorkspaceRefBody>()).toEqual({
        key: 'demo-ws',
        name: 'Demo',
        role: 'editor',
        projectCount: 0,
      });

      const demoted = await harness.app.inject({
        method: 'PATCH',
        url: `/api/workspaces/demo-ws/members/${ada.id}`,
        headers: ownerHeaders,
        payload: { role: 'viewer' },
      });
      expect(demoted.statusCode).toBe(200);
      await seedProjectInWorkspace(harness.db, workspace.id, owner.id);

      const repeated = await accept(harness, adaHeaders, invited.token);
      expect(repeated.statusCode).toBe(200);
      expect(repeated.json<WorkspaceRefBody>()).toEqual({
        key: 'demo-ws',
        name: 'Demo',
        role: 'viewer',
        projectCount: 1,
      });

      const adaRows = await membershipsOf(harness, workspace.id, ada.id);
      expect(adaRows).toHaveLength(1);
      expect(adaRows[0]?.role).toBe('viewer');
      const audits = await harness.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, 'workspace.invite.accept'));
      expect(audits).toHaveLength(1);
    } finally {
      await harness.close();
    }
  });

  it('serialises concurrent accepts and refuses a consumed token for another user or a removed member', async () => {
    const harness = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const ada = await seedUser(harness.db, { email: 'ada@example.com', name: 'Ada' });
      const grace = await seedUser(harness.db, { email: 'grace@example.com', name: 'Grace' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));
      const adaHeaders = authCookie(await seedSession(harness.db, ada.id));
      const graceHeaders = authCookie(await seedSession(harness.db, grace.id));

      const invitation = await createInvitation(harness, ownerHeaders, {
        email: 'ada@example.com',
        role: 'editor',
      });
      expect(invitation.statusCode).toBe(201);
      const invited = invitation.json<InvitationResultBody>();

      const [first, second] = await Promise.all([
        accept(harness, adaHeaders, invited.token),
        accept(harness, adaHeaders, invited.token),
      ]);
      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      const adaRows = await membershipsOf(harness, workspace.id, ada.id);
      expect(adaRows).toHaveLength(1);
      expect(adaRows[0]?.role).toBe('editor');

      const consumed = await accept(harness, graceHeaders, invited.token);
      expect(consumed.statusCode).toBe(404);
      expect(consumed.json()).toMatchObject({ code: 'NOT_FOUND' });
      expect(await membershipsOf(harness, workspace.id, grace.id)).toHaveLength(0);
      const [afterStranger] = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.id, invited.invitation.id));
      expect(afterStranger?.acceptedBy).toBe(ada.id);

      const removed = await harness.app.inject({
        method: 'DELETE',
        url: `/api/workspaces/demo-ws/members/${ada.id}`,
        headers: ownerHeaders,
      });
      expect(removed.statusCode).toBe(204);
      const removedRepeat = await accept(harness, adaHeaders, invited.token);
      expect(removedRepeat.statusCode).toBe(404);
      expect(removedRepeat.json()).toMatchObject({ code: 'NOT_FOUND' });
      expect(await membershipsOf(harness, workspace.id, ada.id)).toHaveLength(0);
      const [afterRemoval] = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.id, invited.invitation.id));
      expect(afterRemoval?.acceptedBy).toBe(ada.id);
    } finally {
      await harness.close();
    }
  });

  it('revokes a pending invitation and refuses an accepted one', async () => {
    const harness = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const viewer = await seedUser(harness.db, { email: 'viewer@example.com', name: 'Viewer' });
      const ada = await seedUser(harness.db, { email: 'ada@example.com', name: 'Ada' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      await addWorkspaceMember(harness.db, workspace.id, viewer.id, 'viewer');
      const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));
      const viewerHeaders = authCookie(await seedSession(harness.db, viewer.id));
      const adaHeaders = authCookie(await seedSession(harness.db, ada.id));

      const pending = await createInvitation(harness, ownerHeaders, { email: null, role: 'editor' });
      expect(pending.statusCode).toBe(201);
      const invitation = pending.json<InvitationResultBody>().invitation;

      const denied = await revoke(harness, viewerHeaders, invitation.id);
      expect(denied.statusCode).toBe(403);
      expect(denied.json()).toMatchObject({ code: 'FORBIDDEN' });

      const first = await revoke(harness, ownerHeaders, invitation.id);
      expect(first.statusCode).toBe(204);
      const [row] = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.id, invitation.id));
      expect(row?.revokedAt?.toISOString()).toBe(CLOCK.toISOString());
      expect(row?.revokedBy).toBe(owner.id);

      const listed = await harness.app.inject({
        method: 'GET',
        url: '/api/workspaces/demo-ws/invitations',
        headers: ownerHeaders,
      });
      expect(listed.statusCode).toBe(200);
      const revokedBody = listed
        .json<InvitationListBody>()
        .items.find((item) => item.id === invitation.id);
      expect(revokedBody?.status).toBe('revoked');
      expect(revokedBody?.revokedAt).toBe(CLOCK.toISOString());

      const repeated = await revoke(harness, ownerHeaders, invitation.id);
      expect(repeated.statusCode).toBe(204);

      const revokedAccept = await accept(harness, adaHeaders, pending.json<InvitationResultBody>().token);
      expect(revokedAccept.statusCode).toBe(404);
      const unknownAccept = await accept(harness, adaHeaders, 'not-a-real-invitation-token');
      expect(unknownAccept.statusCode).toBe(404);
      expect(revokedAccept.json()).toEqual(unknownAccept.json());
      expect(await membershipsOf(harness, workspace.id, ada.id)).toHaveLength(0);

      const consumed = await createInvitation(harness, ownerHeaders, { email: null, role: 'viewer' });
      expect(consumed.statusCode).toBe(201);
      const consumedBody = consumed.json<InvitationResultBody>();
      expect((await accept(harness, adaHeaders, consumedBody.token)).statusCode).toBe(200);
      const acceptedRevoke = await revoke(harness, ownerHeaders, consumedBody.invitation.id);
      expect(acceptedRevoke.statusCode).toBe(409);
      expect(acceptedRevoke.json()).toMatchObject({ code: 'CONFLICT' });

      const unknownDelete = await revoke(harness, ownerHeaders, randomUUID());
      expect(unknownDelete.statusCode).toBe(404);
      expect(unknownDelete.json()).toMatchObject({ code: 'NOT_FOUND' });

      const other = await seedWorkspace(harness.db, 'other-ws', 'Other');
      await addWorkspaceMember(harness.db, other.id, owner.id, 'owner');
      const [foreign] = await harness.db
        .insert(workspaceInvitations)
        .values({
          workspaceId: other.id,
          email: null,
          role: 'viewer',
          tokenHash: sha256('foreign-invitation-token'),
          invitedBy: owner.id,
          expiresAt: new Date(CLOCK.getTime() + SEVEN_DAYS_MS),
        })
        .returning();
      if (!foreign) throw new Error('foreign invitation insert returned no row');
      const foreignDelete = await revoke(harness, ownerHeaders, foreign.id);
      expect(foreignDelete.statusCode).toBe(404);
      expect(foreignDelete.json()).toMatchObject({ code: 'NOT_FOUND' });
      const [foreignAfter] = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.id, foreign.id));
      expect(foreignAfter?.revokedAt).toBeNull();

      const audits = await harness.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, 'workspace.invite.revoke'));
      expect(audits).toHaveLength(1);
      expect(audits[0]?.meta).toEqual({ invitationId: invitation.id });
      expect(JSON.stringify(audits)).not.toContain(pending.json<InvitationResultBody>().token);
    } finally {
      await harness.close();
    }
  });

  it('refuses a revoked email-bound invitation for a different email', async () => {
    const harness = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const grace = await seedUser(harness.db, { email: 'grace@example.com', name: 'Grace' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));
      const graceHeaders = authCookie(await seedSession(harness.db, grace.id));

      const pending = await createInvitation(harness, ownerHeaders, {
        email: 'ada@example.com',
        role: 'editor',
      });
      expect(pending.statusCode).toBe(201);
      const body = pending.json<InvitationResultBody>();
      expect((await revoke(harness, ownerHeaders, body.invitation.id)).statusCode).toBe(204);

      const revoked = await accept(harness, graceHeaders, body.token);
      const unknown = await accept(harness, graceHeaders, 'not-a-real-invitation-token');
      expect(revoked.statusCode).toBe(404);
      expect(revoked.json()).toEqual(unknown.json());
      expect(await membershipsOf(harness, workspace.id, grace.id)).toHaveLength(0);
    } finally {
      await harness.close();
    }
  });

  it('refuses wrong-email, expired and unknown tokens', async () => {
    const harness = await createHarness({}, { now: () => CLOCK });
    try {
      await resetDatabase(harness.db);
      const owner = await seedUser(harness.db, { email: 'owner@example.com', name: 'Owner' });
      const ada = await seedUser(harness.db, { email: 'ada@example.com', name: 'Ada' });
      const grace = await seedUser(harness.db, { email: 'grace@example.com', name: 'Grace' });
      const workspace = await seedWorkspace(harness.db, 'demo-ws', 'Demo');
      await addWorkspaceMember(harness.db, workspace.id, owner.id, 'owner');
      const ownerHeaders = authCookie(await seedSession(harness.db, owner.id));
      const adaHeaders = authCookie(await seedSession(harness.db, ada.id));
      const graceHeaders = authCookie(await seedSession(harness.db, grace.id));

      const expiredLink = await createInvitation(harness, ownerHeaders, { email: null, role: 'editor' });
      expect(expiredLink.statusCode).toBe(201);
      const expiredBody = expiredLink.json<InvitationResultBody>();
      await harness.db
        .update(workspaceInvitations)
        .set({ expiresAt: new Date('2020-01-01T00:00:00.000Z') })
        .where(eq(workspaceInvitations.id, expiredBody.invitation.id));
      const expired = await accept(harness, graceHeaders, expiredBody.token);
      expect(expired.statusCode).toBe(404);
      expect(expired.json()).toMatchObject({ code: 'NOT_FOUND' });

      const unknown = await accept(harness, graceHeaders, 'not-a-real-invitation-token');
      expect(unknown.statusCode).toBe(404);
      expect(unknown.json()).toEqual(expired.json());

      const wrongEmailInvite = await createInvitation(harness, ownerHeaders, {
        email: 'grace@example.com',
        role: 'editor',
      });
      expect(wrongEmailInvite.statusCode).toBe(201);
      const wrongEmailBody = wrongEmailInvite.json<InvitationResultBody>();
      const wrongEmail = await accept(harness, adaHeaders, wrongEmailBody.token);
      expect(wrongEmail.statusCode).toBe(403);
      expect(wrongEmail.json()).toMatchObject({ code: 'FORBIDDEN' });
      expect(await membershipsOf(harness, workspace.id, grace.id)).toHaveLength(0);
      const [refused] = await harness.db
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.id, wrongEmailBody.invitation.id));
      expect(refused?.acceptedAt).toBeNull();
      expect(refused?.acceptedBy).toBeNull();
    } finally {
      await harness.close();
    }
  });
});
