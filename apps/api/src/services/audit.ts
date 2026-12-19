import { auditLog } from '../db/schema.js';
import type { Database } from '../db/client.js';

export type AuditExecutor = Pick<Database, 'insert'>;
export type AuditAction =
  | 'auth.login'
  | 'auth.logout'
  | 'auth.login_failed'
  | 'project.create'
  | 'project.update'
  | 'project.sources.update'
  | 'project.archive'
  | 'study.create'
  | 'study.refresh'
  | 'workspace.create'
  | 'workspace.update'
  | 'workspace.leave'
  | 'workspace.delete'
  | 'workspace.invite.create'
  | 'workspace.invite.accept'
  | 'workspace.invite.revoke'
  | 'member.add'
  | 'member.role'
  | 'member.remove'
  | 'runner.registration_token.create'
  | 'runner.register'
  | 'runner.rotate_token'
  | 'runner.revoke'
  | 'runner.update_policy'
  | 'release.publish'
  | 'release.yank'
  | 'intent.create'
  | 'intent.priority'
  | 'intent.message.create'
  | 'intent.card.submit'
  | 'intent.spec.submit'
  | 'intent.plan.submit'
  | 'intent.runner_groups.update'
  | 'intent.runner_groups.continue_on_auto'
  | 'intent.escalate'
  | 'intent.questions.answer'
  | 'intent.escalation.expire'
  | 'intent.escalation.answer'
  | 'intent.decision.record'
  | 'intent.findings.submit'
  | 'intent.verdict.submit'
  | 'intent.transition'
  | 'intent.accept'
  | 'intent.rework'
  | 'intent.cancel'
  | 'runner.rename'
  | 'runner.batch_pause'
  | 'runner.batch_resume'
  | 'user.profile.update'
  | 'intent.retry'
  | 'intent.start'
  | 'intent.drop'
  | 'intent.stage.resume'
  | 'intent.pause'
  | 'intent.resume'
  | 'intent.spec.accept'
  | 'agent.create'
  | 'agent.update'
  | 'agent.delete'
  | 'skill.create'
  | 'skill.update'
  | 'skill.refresh'
  | 'skill.delete';

export interface AuditEntry {
  readonly actorKind: 'user' | 'runner' | 'system';
  readonly actorId: string;
  readonly action: AuditAction;
  readonly target?: string | null;
  readonly meta?: Record<string, unknown> | null;
}

export async function recordAudit(db: AuditExecutor, entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actorKind: entry.actorKind,
    actorId: entry.actorId,
    action: entry.action,
    target: entry.target ?? null,
    meta: entry.meta ?? null,
  });
}
