import './zod-openapi.js';
import { OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { ApiErrorSchema } from './errors.js';
import {
  DevicePollExpiredSchema,
  DevicePollInputSchema,
  DevicePollResponseSchema,
  DeviceStartResponseSchema,
  LogoutResponseSchema,
  MeSchema,
  ThemeSchema,
  UpdateMeInputSchema,
} from './auth.js';
import {
  CreateProjectInputSchema,
  ProjectHealthSchema,
  ProjectListSchema,
  ProjectSchema,
  UpdateProjectInputSchema,
} from './project.js';
import {
  AddMemberInputSchema,
  MemberListSchema,
  MemberSchema,
  UpdateMemberInputSchema,
} from './member.js';
import {
  AcceptInvitationInputSchema,
  CreateInvitationInputSchema,
  CreateInvitationResultSchema,
  CreateWorkspaceInputSchema,
  InvitationListSchema,
  SetActiveWorkspaceInputSchema,
  UpdateWorkspaceInputSchema,
  WorkspaceDetailSchema,
  WorkspaceKeySchema,
  WorkspaceListSchema,
  WorkspaceRefSchema,
  WorkspaceSchema,
} from './workspace.js';
import {
  CreateRegistrationTokenInputSchema,
  RegisterRunnerInputSchema,
  RegisterRunnerResponseSchema,
  RegistrationTokenSchema,
  RenameRunnerInputSchema,
  RotateRunnerTokenResponseSchema,
  RunnerListSchema,
  RunnerSchema,
} from './runner.js';
import { CursorSchema, CatalogSlugSchema, IdSchema, LimitSchema, ProjectKeySchema } from './common.js';
import {
  BatchPauseInputSchema,
  QueueItemSchema,
  QueueProjectSchema,
  QueueRunnerSchema,
  QueueViewSchema,
} from './queue.js';
import { SseEventSchema, SseQuerySchema } from './events.js';
import {
  ActiveNotificationItemSchema,
  ActiveNotificationListSchema,
  NotificationItemSchema,
  NotificationListSchema,
  NotificationReadAckSchema,
  NotificationReadAllSchema,
  NotificationUnreadCountQuerySchema,
  NotificationUnreadCountSchema,
  NotificationsQuerySchema,
} from './notifications.js';
import {
  ChannelAvailabilitySchema,
  ChannelPreferenceSchema,
  ChannelSettingsSchema,
  PushSubscriptionInputSchema,
  PushSubscriptionViewSchema,
  QuietHoursInputSchema,
  QuietHoursSchema,
  TelegramLinkCodeSchema,
  TelegramLinkStateSchema,
  UpdateChannelSettingsInputSchema,
  UnsubscribeResultSchema,
} from './channels.js';
import {
  AnswerBatchInputSchema,
  AnswerIntentInputSchema,
  BatchAnswerChoiceSchema,
  CreateIntentInputSchema,
  DropIntentInputSchema,
  IntentAnswerResultSchema,
  IntentBatchAnswerResultSchema,
  IntentCardSchema,
  IntentDetailSchema,
  IntentListSchema,
  IntentMessageListSchema,
  IntentMessageSchema,
  IntentPrioritySchema,
  IntentSchema,
  IntentStatusSchema,
  PostIntentMessageInputSchema,
  ReworkIntentInputSchema,
  UpdateIntentInputSchema,
} from './intent.js';
import { SpecBundleSchema, SpecVersionListSchema, SpecVersionSchema } from './spec.js';
import { FindingListSchema, FindingSchema } from './finding.js';
import { PlanSchema, PlanTaskSchema } from './plan.js';
import {
  ReplaceRunnerGroupsInputSchema,
  RunnerGroupListSchema,
  RunnerGroupParamsSchema,
} from './runner-group.js';
import {
  WorkflowListSchema,
  WorkflowSchema,
  WorkflowStageSchema,
} from './workflow.js';
import {
  AgentListSchema,
  AgentSchema,
  CatalogListQuerySchema,
  CreateAgentInputSchema,
  CreateSkillInputSchema,
  SkillListSchema,
  SkillSchema,
  UpdateAgentInputSchema,
  UpdateSkillInputSchema,
} from './agent.js';
import { JobListSchema, JobSchema, StageKindSchema, StageSchema } from './job.js';
import { ClaimCheckSchema, DodResultSchema, GateStatusSchema, VerifyReportSchema } from './verify.js';
import { DecisionSchema } from './decision.js';
import { AcceptanceDodRowSchema, AcceptanceSchema, EvidenceSchema } from './evidence.js';
import { EscalationSchema } from './escalation.js';
import {
  ClaimSchema,
  MemoryBundleQuerySchema,
  MemoryBundleSchema,
  MemoryGraphSchema,
  MemoryHealthSchema,
  MemorySearchQuerySchema,
  MemorySearchResultSchema,
} from './memory.js';
import {
  ProjectSourceModeSchema,
  ProjectSourcesSchema,
  SourcePathSchema,
  StudyClaimDraftSchema,
  StudyOverviewSchema,
  StudyRefreshBlockerSchema,
  StudyRefreshResultSchema,
  StudyResultSchema,
  StudyRunSchema,
  StudyRunStageSchema,
  StudyRunStateSchema,
  UpdateProjectSourcesInputSchema,
} from './study.js';
import {
  ActiveJobRefSchema,
  ContextRoleSchema,
  DiffSummarySchema,
  IntentOverviewSchema,
  IntentSummaryListSchema,
  IntentSummarySchema,
  LastEventSchema,
  MeContextProjectSchema,
  MeContextSchema,
  ProjectRefSchema,
  RunnerDetailSchema,
  RunnerSummaryListSchema,
  RunnerSummarySchema,
  SearchHitSchema,
  SearchQuerySchema,
  SearchResponseSchema,
  TodayEscalationSchema,
  TodaySchema,
  WeekPointSchema,
} from './read-models.js';
import {
  WorkAttentionSchema,
  WorkHealthSchema,
  WorkQuerySchema,
  WorkSegmentsSchema,
  WorkViewSchema,
  WorkWorkspaceSchema,
} from './work.js';
import {
  ChannelSchema,
  ReleasePublishInputSchema,
  ReleaseSchema,
  ReleaseYankInputSchema,
  RunnerLastUpdateSchema,
  RunnerUpdateSchema,
  SemVerSchema,
  UpdateAssetSchema,
  UpdateManifestSchema,
  UpdatePolicyInputSchema,
  UpdateReportInputSchema,
} from './release.js';

const ProjectParams = z.object({ key: ProjectKeySchema });
const WorkspaceParams = z.object({ key: WorkspaceKeySchema });
const RunnerParams = z.object({ id: IdSchema });
const WorkspaceMemberParams = z.object({ key: WorkspaceKeySchema, userId: IdSchema });
const WorkspaceInvitationParams = z.object({ key: WorkspaceKeySchema, id: IdSchema });
const IntentParams = z.object({ id: IdSchema });
const NotificationParams = z.object({ id: IdSchema });
const AgentParams = z.object({ id: IdSchema });
const SkillParams = z.object({ id: IdSchema });
const AgentSkillParams = z.object({ id: IdSchema, slug: CatalogSlugSchema });
const CursorQuery = z.object({ cursor: CursorSchema, limit: LimitSchema });
const IntentSummaryQuery = z.object({
  project: ProjectKeySchema.optional(),
  status: IntentStatusSchema.optional(),
  stage: StageKindSchema.optional(),
  cursor: CursorSchema,
  limit: LimitSchema,
});

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ApiErrorSchema } },
});

const sessionAuth: Record<string, string[]>[] = [{ session: [] }, { bearerSession: [] }];

export function buildOpenApiDocument(): ReturnType<OpenApiGeneratorV31['generateDocument']> {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'session', {
    type: 'apiKey',
    in: 'cookie',
    name: 'intentra_session',
  });
  registry.registerComponent('securitySchemes', 'bearerSession', { type: 'http', scheme: 'bearer' });
  registry.registerComponent('securitySchemes', 'releasePublish', { type: 'http', scheme: 'bearer' });
  registry.registerComponent('securitySchemes', 'runnerToken', { type: 'http', scheme: 'bearer' });

  registry.register('Me', MeSchema);
  registry.register('LogoutResponse', LogoutResponseSchema);
  registry.register('DeviceStartResponse', DeviceStartResponseSchema);
  registry.register('DevicePollInput', DevicePollInputSchema);
  registry.register('DevicePollExpired', DevicePollExpiredSchema);
  registry.register('DevicePollResponse', DevicePollResponseSchema);
  registry.register('Project', ProjectSchema);
  registry.register('ProjectHealth', ProjectHealthSchema);
  registry.register('ProjectList', ProjectListSchema);
  registry.register('CreateProjectInput', CreateProjectInputSchema);
  registry.register('UpdateProjectInput', UpdateProjectInputSchema);
  registry.register('ProjectSources', ProjectSourcesSchema);
  registry.register('UpdateProjectSourcesInput', UpdateProjectSourcesInputSchema);
  registry.register('Member', MemberSchema);
  registry.register('MemberList', MemberListSchema);
  registry.register('AddMemberInput', AddMemberInputSchema);
  registry.register('WorkspaceRef', WorkspaceRefSchema);
  registry.register('Workspace', WorkspaceSchema);
  registry.register('WorkspaceDetail', WorkspaceDetailSchema);
  registry.register('WorkspaceList', WorkspaceListSchema);
  registry.register('CreateWorkspaceInput', CreateWorkspaceInputSchema);
  registry.register('UpdateWorkspaceInput', UpdateWorkspaceInputSchema);
  registry.register('SetActiveWorkspaceInput', SetActiveWorkspaceInputSchema);
  registry.register('Runner', RunnerListSchema.shape.items.element);
  registry.register('RunnerList', RunnerListSchema);
  registry.register('RegisterRunnerInput', RegisterRunnerInputSchema);
  registry.register('RegisterRunnerResponse', RegisterRunnerResponseSchema);
  registry.register('RegistrationToken', RegistrationTokenSchema);
  registry.register('CreateRegistrationTokenInput', CreateRegistrationTokenInputSchema);
  registry.register('RotateRunnerTokenResponse', RotateRunnerTokenResponseSchema);
  registry.register('SseEvent', SseEventSchema);
  registry.register('NotificationItem', NotificationItemSchema);
  registry.register('NotificationList', NotificationListSchema);
  registry.register('ActiveNotificationItem', ActiveNotificationItemSchema);
  registry.register('ActiveNotificationList', ActiveNotificationListSchema);
  registry.register('NotificationUnreadCount', NotificationUnreadCountSchema);
  registry.register('NotificationReadAck', NotificationReadAckSchema);
  registry.register('NotificationReadAll', NotificationReadAllSchema);
  registry.register('NotificationsQuery', NotificationsQuerySchema);
  registry.register('ChannelSettings', ChannelSettingsSchema);
  registry.register('ChannelAvailability', ChannelAvailabilitySchema);
  registry.register('ChannelPreference', ChannelPreferenceSchema);
  registry.register('QuietHours', QuietHoursSchema);
  registry.register('QuietHoursInput', QuietHoursInputSchema);
  registry.register('PushSubscription', PushSubscriptionViewSchema);
  registry.register('PushSubscriptionInput', PushSubscriptionInputSchema);
  registry.register('TelegramLinkCode', TelegramLinkCodeSchema);
  registry.register('TelegramLinkState', TelegramLinkStateSchema);
  registry.register('UpdateChannelSettingsInput', UpdateChannelSettingsInputSchema);
  registry.register('UnsubscribeResult', UnsubscribeResultSchema);
  registry.register('MemorySearchResult', MemorySearchResultSchema);  registry.register('MemoryGraph', MemoryGraphSchema);
  registry.register('Claim', ClaimSchema);
  registry.register('MemoryBundle', MemoryBundleSchema);
  registry.register('MemoryHealth', MemoryHealthSchema);
  registry.register('MemoryBundleQuery', MemoryBundleQuerySchema);
  registry.register('ApiError', ApiErrorSchema);
  registry.register('Intent', IntentSchema);
  registry.register('IntentList', IntentListSchema);
  registry.register('IntentDetail', IntentDetailSchema);
  registry.register('IntentCard', IntentCardSchema);
  registry.register('IntentMessage', IntentMessageSchema);
  registry.register('IntentAnswerResult', IntentAnswerResultSchema);
  registry.register('CreateIntentInput', CreateIntentInputSchema);
  registry.register('UpdateIntentInput', UpdateIntentInputSchema);
  registry.register('IntentPriority', IntentPrioritySchema);
  registry.register('PostIntentMessageInput', PostIntentMessageInputSchema);
  registry.register('AnswerIntentInput', AnswerIntentInputSchema);
  registry.register('AnswerBatchInput', AnswerBatchInputSchema);
  registry.register('BatchAnswerChoice', BatchAnswerChoiceSchema);
  registry.register('IntentBatchAnswerResult', IntentBatchAnswerResultSchema);
  registry.register('ReworkIntentInput', ReworkIntentInputSchema);
  registry.register('DropIntentInput', DropIntentInputSchema);
  registry.register('SpecBundle', SpecBundleSchema);
  registry.register('Finding', FindingSchema);
  registry.register('FindingList', FindingListSchema);
  registry.register('Plan', PlanSchema);
  registry.register('PlanTask', PlanTaskSchema);
  registry.register('Workflow', WorkflowSchema);
  registry.register('WorkflowStage', WorkflowStageSchema);
  registry.register('WorkflowList', WorkflowListSchema);
  registry.register('Job', JobSchema);
  registry.register('JobList', JobListSchema);
  registry.register('Decision', DecisionSchema);
  registry.register('Evidence', EvidenceSchema);
  registry.register('Escalation', EscalationSchema);
  registry.register('Stage', StageSchema);
  registry.register('GateStatus', GateStatusSchema);
  registry.register('ClaimCheck', ClaimCheckSchema);
  registry.register('VerifyReport', VerifyReportSchema);
  registry.register('Theme', ThemeSchema);
  registry.register('UpdateMeInput', UpdateMeInputSchema);
  registry.register('DodResult', DodResultSchema);
  registry.register('AcceptanceDodRow', AcceptanceDodRowSchema);
  registry.register('Acceptance', AcceptanceSchema);
  registry.register('SpecVersion', SpecVersionSchema);
  registry.register('SpecVersionList', SpecVersionListSchema);
  registry.register('RenameRunnerInput', RenameRunnerInputSchema);
  registry.register('ProjectRef', ProjectRefSchema);
  registry.register('ContextRole', ContextRoleSchema);
  registry.register('MeContextProject', MeContextProjectSchema);
  registry.register('MeContext', MeContextSchema);
  registry.register('DiffSummary', DiffSummarySchema);
  registry.register('ActiveJobRef', ActiveJobRefSchema);
  registry.register('IntentSummary', IntentSummarySchema);
  registry.register('IntentSummaryList', IntentSummaryListSchema);
  registry.register('RunnerSummary', RunnerSummarySchema);
  registry.register('RunnerSummaryList', RunnerSummaryListSchema);
  registry.register('RunnerDetail', RunnerDetailSchema);
  registry.register('QueueItem', QueueItemSchema);
  registry.register('QueueProject', QueueProjectSchema);
  registry.register('QueueRunner', QueueRunnerSchema);
  registry.register('QueueView', QueueViewSchema);
  registry.register('BatchPauseInput', BatchPauseInputSchema);
  registry.register('TodayEscalation', TodayEscalationSchema);
  registry.register('WeekPoint', WeekPointSchema);
  registry.register('Today', TodaySchema);
  registry.register('LastEvent', LastEventSchema);
  registry.register('IntentOverview', IntentOverviewSchema);
  registry.register('SearchHit', SearchHitSchema);
  registry.register('SearchResponse', SearchResponseSchema);
  registry.register('SearchQuery', SearchQuerySchema);
  registry.register('WorkWorkspace', WorkWorkspaceSchema);
  registry.register('WorkAttention', WorkAttentionSchema);
  registry.register('WorkSegments', WorkSegmentsSchema);
  registry.register('WorkHealth', WorkHealthSchema);
  registry.register('WorkView', WorkViewSchema);
  registry.register('WorkQuery', WorkQuerySchema);
  registry.register('UpdateAsset', UpdateAssetSchema);
  registry.register('UpdateManifest', UpdateManifestSchema);
  registry.register('ReleasePublishInput', ReleasePublishInputSchema);
  registry.register('RunnerUpdate', RunnerUpdateSchema);
  registry.register('UpdatePolicyInput', UpdatePolicyInputSchema);
  registry.register('UpdateReportInput', UpdateReportInputSchema);
  registry.register('Release', ReleaseSchema);
  registry.register('ReleaseYankInput', ReleaseYankInputSchema);
  registry.register('RunnerLastUpdate', RunnerLastUpdateSchema);
  registry.register('Agent', AgentSchema);
  registry.register('AgentList', AgentListSchema);
  registry.register('CreateAgentInput', CreateAgentInputSchema);
  registry.register('UpdateAgentInput', UpdateAgentInputSchema);
  registry.register('Skill', SkillSchema);
  registry.register('SkillList', SkillListSchema);
  registry.register('CreateSkillInput', CreateSkillInputSchema);
  registry.register('UpdateSkillInput', UpdateSkillInputSchema);
  registry.register('ProjectSourceMode', ProjectSourceModeSchema);
  registry.register('SourcePath', SourcePathSchema);
  registry.register('StudyClaimDraft', StudyClaimDraftSchema);
  registry.register('StudyResult', StudyResultSchema);
  registry.register('StudyRunState', StudyRunStateSchema);
  registry.register('StudyRunStage', StudyRunStageSchema);
  registry.register('StudyRun', StudyRunSchema);
  registry.register('StudyRefreshBlocker', StudyRefreshBlockerSchema);
  registry.register('StudyOverview', StudyOverviewSchema);
  registry.register('StudyRefreshResult', StudyRefreshResultSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/auth/login',
    tags: ['auth'],
    summary: 'Start the OIDC authorization code + PKCE flow',
    request: { query: z.object({ redirect: z.string().max(500).optional() }) },
    responses: {
      302: { description: 'Redirect to the OIDC provider' },
      503: errorResponse('OIDC is not configured'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/auth/callback',
    tags: ['auth'],
    summary: 'Finish the OIDC flow: verify state, exchange the code, provision the user, set the session cookie',
    request: { query: z.object({ code: z.string(), state: z.string(), iss: z.string().optional() }) },
    responses: {
      302: { description: 'Session established, redirect to the app' },
      400: errorResponse('Invalid state or code'),
      401: errorResponse('OIDC token validation failed'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/auth/device/start',
    tags: ['auth'],
    summary: 'Start an OIDC device authorization for a browserless client',
    responses: {
      200: {
        description: 'Device flow started; the client polls with flowId',
        content: { 'application/json': { schema: DeviceStartResponseSchema } },
      },
      404: errorResponse('OIDC is not configured'),
      502: errorResponse('The OIDC provider failed'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/auth/device/poll',
    tags: ['auth'],
    summary: 'Poll a device flow; on approval it returns the bearer session token',
    request: { body: { content: { 'application/json': { schema: DevicePollInputSchema } } } },
    responses: {
      200: {
        description: 'Flow state',
        content: { 'application/json': { schema: DevicePollResponseSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('The OIDC email cannot be linked to an existing account'),
      404: errorResponse('Unknown flow or OIDC is not configured'),
      410: {
        description: 'The flow was already consumed',
        content: { 'application/json': { schema: DevicePollExpiredSchema } },
      },
      502: errorResponse('The OIDC provider failed'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/auth/logout',
    tags: ['auth'],
    summary: 'Delete the local session and clear the cookie',
    security: sessionAuth,
    responses: {
      200: {
        description: 'Session deleted; redirectUrl is the RP-initiated logout URL when the IdP supports it',
        content: { 'application/json': { schema: LogoutResponseSchema } },
      },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/auth/me',
    tags: ['auth'],
    summary: 'Current user',
    security: sessionAuth,
    responses: {
      200: { description: 'Current user', content: { 'application/json': { schema: MeSchema } } },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/auth/me',
    tags: ['auth'],
    summary: 'Update the profile preferences of the current user',
    security: sessionAuth,
    request: { body: { content: { 'application/json': { schema: UpdateMeInputSchema } } } },
    responses: {
      200: { description: 'Updated current user', content: { 'application/json': { schema: MeSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('The active project is not accessible'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/me/context',
    tags: ['read-models'],
    summary: 'Current user with the workspace memberships, the active workspace and the accessible projects',
    security: sessionAuth,
    responses: {
      200: { description: 'User, workspace and project context', content: { 'application/json': { schema: MeContextSchema } } },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/me/context',
    tags: ['read-models'],
    summary: 'Persist the selected active workspace and return the recomputed context',
    security: sessionAuth,
    request: { body: { content: { 'application/json': { schema: SetActiveWorkspaceInputSchema } } } },
    responses: {
      200: { description: 'User, workspace and project context', content: { 'application/json': { schema: MeContextSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('The workspace is not a membership of the caller'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/workspaces',
    tags: ['workspaces'],
    summary: 'Workspaces the caller is a member of, ordered by key',
    security: sessionAuth,
    responses: {
      200: { description: 'Workspace memberships', content: { 'application/json': { schema: WorkspaceListSchema } } },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/workspaces',
    tags: ['workspaces'],
    summary: 'Create a workspace; the instance admin only',
    security: sessionAuth,
    request: { body: { content: { 'application/json': { schema: CreateWorkspaceInputSchema } } } },
    responses: {
      201: {
        description: 'Created workspace with the caller as owner',
        content: { 'application/json': { schema: WorkspaceDetailSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      409: errorResponse('Workspace key already exists'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}',
    tags: ['workspaces'],
    summary: 'Workspace summary with the caller role and counts',
    security: sessionAuth,
    request: { params: WorkspaceParams },
    responses: {
      200: { description: 'Workspace summary', content: { 'application/json': { schema: WorkspaceDetailSchema } } },
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/queue',
    tags: ['workspaces'],
    security: sessionAuth,
    summary: 'Workspace queue: per project the queued items with position, reason, lane and wait, and the bound runners',
    request: { params: WorkspaceParams },
    responses: {
      200: { description: 'Workspace queue read model', content: { 'application/json': { schema: QueueViewSchema } } },
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/notifications/active',
    tags: ['notifications'],
    security: sessionAuth,
    summary:
      'Active notifications grouped by intent or runner: one row per decision, the open-question count and the underlying ids',
    request: { params: WorkspaceParams },
    responses: {
      200: {
        description: 'Active notifications grouped',
        content: { 'application/json': { schema: ActiveNotificationListSchema } },
      },
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/work',
    tags: ['workspaces'],
    security: sessionAuth,
    summary: 'Workspace Work home: attention, segment counts, one intent page, the queue and system health',
    request: { params: WorkspaceParams, query: WorkQuerySchema },
    responses: {
      200: { description: 'Workspace Work read model', content: { 'application/json': { schema: WorkViewSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/workspaces/{key}',
    tags: ['workspaces'],
    summary: 'Rename a workspace; the owner only',
    security: sessionAuth,
    request: {
      params: WorkspaceParams,
      body: { content: { 'application/json': { schema: UpdateWorkspaceInputSchema } } },
    },
    responses: {
      200: { description: 'Updated workspace summary', content: { 'application/json': { schema: WorkspaceDetailSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/workspaces/{key}',
    tags: ['workspaces'],
    summary:
      'Delete a workspace with its projects, intents, memory, notifications, invitations and memberships; the owner only',
    security: sessionAuth,
    request: { params: WorkspaceParams },
    responses: {
      204: { description: 'Workspace deleted; runners stay with their owners' },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/workspaces/{key}/leave',
    tags: ['workspaces'],
    summary: 'Leave a workspace; any member, but the last owner is refused',
    security: sessionAuth,
    request: { params: WorkspaceParams },
    responses: {
      204: { description: 'Membership removed' },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The last workspace owner cannot leave'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/members',
    tags: ['workspaces'],
    summary: 'Workspace members',
    security: sessionAuth,
    request: { params: WorkspaceParams, query: CursorQuery },
    responses: {
      200: { description: 'Workspace members', content: { 'application/json': { schema: MemberListSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/workspaces/{key}/members',
    tags: ['workspaces'],
    summary: 'Invite a workspace member or raise an existing role; the owner only',
    security: sessionAuth,
    request: {
      params: WorkspaceParams,
      body: { content: { 'application/json': { schema: AddMemberInputSchema } } },
    },
    responses: {
      201: { description: 'Member added or raised', content: { 'application/json': { schema: MemberSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('User not found'),
      409: errorResponse('Member already has the same or a higher role'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/workspaces/{key}/intents',
    tags: ['intents'],
    summary: 'Create a workspace intent with an optional ordered project scope; editors and owners',
    security: sessionAuth,
    request: {
      params: WorkspaceParams,
      body: { content: { 'application/json': { schema: CreateIntentInputSchema } } },
    },
    responses: {
      201: { description: 'Created intent', content: { 'application/json': { schema: IntentSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Workspace not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/workspaces/{key}/invitations',
    tags: ['workspaces'],
    summary: 'Create an email or link invitation with a one-time token; the owner only',
    security: sessionAuth,
    request: {
      params: WorkspaceParams,
      body: { content: { 'application/json': { schema: CreateInvitationInputSchema } } },
    },
    responses: {
      201: {
        description: 'Created invitation with its one-time token and link',
        content: { 'application/json': { schema: CreateInvitationResultSchema } },
      },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/invitations',
    tags: ['workspaces'],
    summary: 'List invitations without a token or link; the owner only',
    security: sessionAuth,
    request: { params: WorkspaceParams },
    responses: {
      200: { description: 'Invitations', content: { 'application/json': { schema: InvitationListSchema } } },
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/workspaces/{key}/invitations/{id}',
    tags: ['workspaces'],
    summary: 'Revoke a pending invitation; the owner only',
    security: sessionAuth,
    request: { params: WorkspaceInvitationParams },
    responses: {
      204: { description: 'Invitation revoked' },
      403: errorResponse('Forbidden'),
      404: errorResponse('Invitation not found'),
      409: errorResponse('Invitation already accepted'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/invitations/accept',
    tags: ['workspaces'],
    summary: 'Accept an invitation token carried in the request body',
    security: sessionAuth,
    request: { body: { content: { 'application/json': { schema: AcceptInvitationInputSchema } } } },
    responses: {
      200: { description: 'Joined workspace', content: { 'application/json': { schema: WorkspaceRefSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('The invitation is bound to another email'),
      404: errorResponse('Invitation not found, expired, revoked or already accepted'),
      409: errorResponse('Already a workspace member'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/workspaces/{key}/members/{userId}',
    tags: ['workspaces'],
    summary: 'Change a workspace member role with the last-owner guard; the owner only',
    security: sessionAuth,
    request: {
      params: WorkspaceMemberParams,
      body: { content: { 'application/json': { schema: UpdateMemberInputSchema } } },
    },
    responses: {
      200: { description: 'Updated member', content: { 'application/json': { schema: MemberSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Member not found'),
      409: errorResponse('The last owner cannot be demoted'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/workspaces/{key}/members/{userId}',
    tags: ['workspaces'],
    summary: 'Remove a workspace member with the last-owner guard; the owner only',
    security: sessionAuth,
    request: { params: WorkspaceMemberParams },
    responses: {
      204: { description: 'Member removed' },
      403: errorResponse('Forbidden'),
      404: errorResponse('Member not found'),
      409: errorResponse('The last owner cannot be removed'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/today',
    tags: ['read-models'],
    summary: 'Today: what requires the user, work in motion, runners and the accepted-intent week',
    security: sessionAuth,
    request: { query: z.object({ project: ProjectKeySchema.optional() }) },
    responses: {
      200: { description: 'Today payload', content: { 'application/json': { schema: TodaySchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/projects',
    tags: ['projects'],
    security: sessionAuth,
    request: { query: CursorQuery },
    responses: {
      200: { description: 'Projects visible to the user', content: { 'application/json': { schema: ProjectListSchema } } },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/projects',
    tags: ['projects'],
    security: sessionAuth,
    request: { body: { content: { 'application/json': { schema: CreateProjectInputSchema } } } },
    responses: {
      201: { description: 'Created project', content: { 'application/json': { schema: ProjectSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      409: errorResponse('Project key already exists'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}',
    tags: ['projects'],
    security: sessionAuth,
    request: { params: ProjectParams },
    responses: {
      200: { description: 'Project', content: { 'application/json': { schema: ProjectSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/projects/{key}',
    tags: ['projects'],
    security: sessionAuth,
    request: {
      params: ProjectParams,
      body: { content: { 'application/json': { schema: UpdateProjectInputSchema } } },
    },
    responses: {
      200: { description: 'Updated project', content: { 'application/json': { schema: ProjectSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/projects/{key}',
    tags: ['projects'],
    security: sessionAuth,
    request: { params: ProjectParams },
    responses: {
      204: { description: 'Project archived' },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/members',
    tags: ['members'],
    security: sessionAuth,
    request: { params: ProjectParams },
    responses: {
      200: { description: 'Project members', content: { 'application/json': { schema: MemberListSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/runners',
    tags: ['runners'],
    security: sessionAuth,
    request: { query: CursorQuery },
    responses: {
      200: { description: 'Runners visible to the user', content: { 'application/json': { schema: RunnerSummaryListSchema } } },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/runners',
    tags: ['runners'],
    security: sessionAuth,
    summary: 'Runners bound to one project',
    request: { params: ProjectParams, query: CursorQuery },
    responses: {
      200: {
        description: 'Runner summary page',
        content: { 'application/json': { schema: RunnerSummaryListSchema } },
      },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/projects/{key}/runners/registration-token',
    tags: ['runners'],
    security: sessionAuth,
    summary: 'Create a one-time runner registration token (TTL 15 minutes)',
    request: { params: ProjectParams },
    responses: {
      201: { description: 'Registration token, shown once', content: { 'application/json': { schema: RegistrationTokenSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/runners/register',
    tags: ['runners'],
    summary: 'Redeem a registration token; the runner token is returned once and stored hashed',
    request: { body: { content: { 'application/json': { schema: RegisterRunnerInputSchema } } } },
    responses: {
      201: { description: 'Registered runner', content: { 'application/json': { schema: RegisterRunnerResponseSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Unknown or expired registration token'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/runners/{id}/rotate-token',
    tags: ['runners'],
    security: sessionAuth,
    request: { params: RunnerParams },
    responses: {
      200: { description: 'New runner token, shown once', content: { 'application/json': { schema: RotateRunnerTokenResponseSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/runners/{id}',
    tags: ['runners'],
    security: sessionAuth,
    summary: 'Runner detail with the caller-visible active jobs, artifacts and heartbeat',
    request: { params: RunnerParams },
    responses: {
      200: { description: 'Runner detail', content: { 'application/json': { schema: RunnerDetailSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/runners/{id}',
    tags: ['runners'],
    security: sessionAuth,
    summary: 'Rename a runner; the owner only',
    request: {
      params: RunnerParams,
      body: { content: { 'application/json': { schema: RenameRunnerInputSchema } } },
    },
    responses: {
      200: { description: 'Renamed runner', content: { 'application/json': { schema: RunnerSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/api/runners/{id}/batch-pause',
    tags: ['runners'],
    security: sessionAuth,
    summary: 'Pause or resume new batch offers on a runner; the owner only and idempotent',
    request: {
      params: RunnerParams,
      body: { content: { 'application/json': { schema: BatchPauseInputSchema } } },
    },
    responses: {
      200: { description: 'Runner with batchPausedAt set or cleared', content: { 'application/json': { schema: RunnerSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/runners/{id}',
    tags: ['runners'],
    security: sessionAuth,
    request: { params: RunnerParams },
    responses: {
      204: { description: 'Runner revoked' },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/admin/releases',
    tags: ['runners'],
    security: [{ releasePublish: [] }],
    summary: 'Publish a signed runner release; a repeat publish updates the same version',
    request: { body: { content: { 'application/json': { schema: ReleasePublishInputSchema } } } },
    responses: {
      201: { description: 'Release published', content: { 'application/json': { schema: ReleaseSchema } } },
      200: { description: 'Release republished', content: { 'application/json': { schema: ReleaseSchema } } },
      400: errorResponse('The manifest, its signature or its size is invalid'),
      401: errorResponse('Wrong publish token'),
      503: errorResponse('Release publishing or the release key is not configured'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/releases/{version}/yank',
    tags: ['runners'],
    security: [{ releasePublish: [] }],
    summary: 'Yank or un-yank a release',
    request: {
      params: z.object({ version: SemVerSchema }),
      body: { content: { 'application/json': { schema: ReleaseYankInputSchema } } },
    },
    responses: {
      204: { description: 'Release yanked or restored' },
      400: errorResponse('Validation failed'),
      401: errorResponse('Wrong publish token'),
      404: errorResponse('Unknown release'),
      503: errorResponse('Release publishing or the release key is not configured'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/runners/update',
    tags: ['runners'],
    security: [{ runnerToken: [] }],
    summary: 'Resolve the update for the authenticated runner',
    request: {
      query: z.object({ current: z.string().optional(), channel: ChannelSchema.optional() }),
    },
    responses: {
      200: { description: 'Update decision', content: { 'application/json': { schema: RunnerUpdateSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Unknown or revoked runner token'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/runners/update/artifact/{fileName}',
    tags: ['runners'],
    security: [{ runnerToken: [] }],
    summary: 'Stream a release artifact verified against the signed manifest',
    request: { params: z.object({ fileName: z.string().min(1).max(255) }) },
    responses: {
      200: {
        description: 'Artifact bytes with Content-Length and a sha-256 Digest',
        content: { 'application/octet-stream': { schema: z.string() } },
      },
      401: errorResponse('Unknown or revoked runner token'),
      404: errorResponse('Unknown or yanked artifact'),
      502: errorResponse('The artifact source failed, timed out or returned other bytes'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/runners/update/report',
    tags: ['runners'],
    security: [{ runnerToken: [] }],
    summary: 'Record an applied, rolled-back or failed runner update',
    request: { body: { content: { 'application/json': { schema: UpdateReportInputSchema } } } },
    responses: {
      204: { description: 'Update report recorded' },
      400: errorResponse('Validation failed'),
      401: errorResponse('Unknown or revoked runner token'),
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/api/runners/{id}/update-policy',
    tags: ['runners'],
    security: sessionAuth,
    summary: 'Pin a runner version or disable auto-update',
    request: {
      params: RunnerParams,
      body: { content: { 'application/json': { schema: UpdatePolicyInputSchema } } },
    },
    responses: {
      204: { description: 'Update policy changed' },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('Runner is revoked'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/intents',
    tags: ['intents'],
    security: sessionAuth,
    request: { params: ProjectParams, query: CursorQuery },
    responses: {
      200: { description: 'Intents of the project', content: { 'application/json': { schema: IntentListSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/projects/{key}/intents',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Create an intent in draft',
    request: {
      params: ProjectParams,
      body: { content: { 'application/json': { schema: CreateIntentInputSchema } } },
    },
    responses: {
      201: { description: 'Created intent', content: { 'application/json': { schema: IntentSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Intent summaries across the accessible projects',
    request: { query: IntentSummaryQuery },
    responses: {
      200: {
        description: 'Intent summary page',
        content: { 'application/json': { schema: IntentSummaryListSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Intent with its front-office card and open escalations',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent detail', content: { 'application/json': { schema: IntentDetailSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/intents/{id}',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Change the priority of an intent',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: UpdateIntentInputSchema } } },
    },
    responses: {
      200: { description: 'Updated intent', content: { 'application/json': { schema: IntentSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/overview',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Intent overview: stages, active job, last event and the next stage',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent overview', content: { 'application/json': { schema: IntentOverviewSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/messages',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Stored message history of the front-office conversation, newest first',
    request: { params: IntentParams, query: CursorQuery },
    responses: {
      200: { description: 'Message page', content: { 'application/json': { schema: IntentMessageListSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/messages',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Post a user message to the front-office conversation',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: PostIntentMessageInputSchema } } },
    },
    responses: {
      201: { description: 'Stored message', content: { 'application/json': { schema: IntentMessageSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The intent is closed'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/answer',
    tags: ['intents'],
    security: sessionAuth,
    deprecated: true,
    summary: 'Answer an escalation; the answer becomes an accepted decision',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: AnswerIntentInputSchema } } },
    },
    responses: {
      200: { description: 'Escalation answered', content: { 'application/json': { schema: IntentAnswerResultSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('Escalation is already resolved'),
      410: errorResponse('Escalation expired and applied its default'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/answers',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Answer every open question of a batch; the answers become accepted decisions',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: AnswerBatchInputSchema } } },
    },
    responses: {
      200: { description: 'Batch answered', content: { 'application/json': { schema: IntentBatchAnswerResultSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('A question of the batch is already resolved'),
      410: errorResponse('The batch expired and applied its defaults'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/runner-groups',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Read the intent runner-group partition',
    request: { params: IntentParams },
    responses: {
      200: {
        description: 'Runner groups with their projects, pin and computed state',
        content: { 'application/json': { schema: RunnerGroupListSchema } },
      },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/api/intents/{id}/runner-groups',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Replace the runner-group partition',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: ReplaceRunnerGroupsInputSchema } } },
    },
    responses: {
      200: {
        description: 'Stored partition',
        content: { 'application/json': { schema: RunnerGroupListSchema } },
      },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/runner-groups/{groupId}/continue-on-auto',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Clear the pin of one runner group and dispatch',
    request: { params: RunnerGroupParamsSchema },
    responses: {
      200: {
        description: 'Partition with the group on auto',
        content: { 'application/json': { schema: RunnerGroupListSchema } },
      },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/accept',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Accept a verified intent',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Accepted intent', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('Intent is not awaiting acceptance'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/rework',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Send an intent back to build with a reason',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: ReworkIntentInputSchema } } },
    },
    responses: {
      200: { description: 'Intent sent back to build', content: { 'application/json': { schema: IntentSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('Intent is not awaiting acceptance'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/cancel',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Cancel the intent',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Cancelled intent', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The intent is already terminal'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/retry',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Retry the latest failed stage of an intent',
    description:
      'Restarts the latest failed stage of the same kind when no job is active. A failed build stage continues each task at its latest task run: a task whose verify succeeded is skipped, a failed verify sends the task back to build, and a crashed or cancelled task stage resumes on its branch. A blocked stage is resumed instead, and a terminal intent cannot be retried.',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent with the new stage and its queued job(s)', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The latest stage is not failed, is blocked, or a job or stage is active'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/pause',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Pause the intent: stop offering its queued jobs and let the running job finish',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Paused intent with pausedAt set', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The intent is already paused or terminal'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/resume',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Continue a paused intent and offer its queued jobs again',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Resumed intent with pausedAt null', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The intent is not paused or is terminal'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/start',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Start the work: create the intake stage and cancel queued discussion jobs',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent whose intake stage started', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The intent is terminal, accepted or already started'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/drop',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Drop an intent before acceptance and record the reason',
    request: {
      params: IntentParams,
      body: { content: { 'application/json': { schema: DropIntentInputSchema } } },
    },
    responses: {
      200: { description: 'Dropped intent', content: { 'application/json': { schema: IntentSchema } } },
      400: errorResponse('Validation failed'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The intent is terminal or accepted'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/stages/resume',
    tags: ['intents'],
    security: sessionAuth,
    summary: 'Resume a blocked stage with a fresh round budget',
    description: 'A blocked spec_critic or review stage has no automated exit; a human decides to run it again.',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent whose blocked stage runs again', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The latest stage is not blocked or a job is active'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/intents/{id}/spec/accept',
    tags: ['spec'],
    security: sessionAuth,
    summary: 'Accept a spec the critic blocked and continue to the plan',
    description: 'The human is the final arbiter of the spec; open spec findings are kept as waived.',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent whose spec is approved and whose plan stage started', content: { 'application/json': { schema: IntentSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The spec critic stage is not blocked or a job is active'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/spec',
    tags: ['spec'],
    security: sessionAuth,
    summary: 'Latest spec with its acceptance criteria and definition of done',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Spec bundle', content: { 'application/json': { schema: SpecBundleSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/spec/versions',
    tags: ['spec'],
    security: sessionAuth,
    summary: 'Spec version metadata, newest first, without bodies',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Spec versions', content: { 'application/json': { schema: SpecVersionListSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/findings',
    tags: ['spec'],
    security: sessionAuth,
    request: { params: IntentParams, query: CursorQuery },
    responses: {
      200: { description: 'Findings, newest first', content: { 'application/json': { schema: FindingListSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/plan',
    tags: ['spec'],
    security: sessionAuth,
    request: { params: IntentParams },
    responses: {
      200: { description: 'Build plan', content: { 'application/json': { schema: PlanSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/jobs',
    tags: ['intents'],
    security: sessionAuth,
    request: { params: IntentParams, query: CursorQuery },
    responses: {
      200: { description: 'Agent jobs, newest first', content: { 'application/json': { schema: JobListSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/evidence',
    tags: ['spec'],
    security: sessionAuth,
    summary: 'Decisions, findings and verdicts behind the intent',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Evidence pack', content: { 'application/json': { schema: EvidenceSchema } } },
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/runners/ws',
    tags: ['runners'],
    summary: 'Runner WebSocket: hello, heartbeat, job offers and job events',
    description:
      'Upgrade with the runner token in the Authorization header (Bearer) or the token query parameter. ' +
      'Job-scoped messages carry jobId and a monotonically increasing seq; seq is idempotent.',
    responses: {
      101: { description: 'Switching protocols to WebSocket' },
      401: errorResponse('Unknown, revoked or expired runner token'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/metrics',
    tags: ['ops'],
    summary: 'Prometheus text metrics for stages, jobs, findings and tokens',
    responses: { 200: { description: 'Prometheus exposition format', content: { 'text/plain': { schema: z.string() } } } },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/events',
    tags: ['events'],
    security: sessionAuth,
    summary: 'Server-sent events for the user; optionally narrowed to one project',
    request: { query: SseQuerySchema },
    responses: {
      200: { description: 'Server-sent event stream', content: { 'text/event-stream': { schema: z.string() } } },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/notifications',
    tags: ['notifications'],
    security: sessionAuth,
    summary: 'Notification inbox, newest first or unread first for the bell, optionally scoped to one workspace',
    request: { query: NotificationsQuerySchema },
    responses: {
      200: { description: 'Notification page', content: { 'application/json': { schema: NotificationListSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('The workspace is not a membership of the caller'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/notifications/unread-count',
    tags: ['notifications'],
    security: sessionAuth,
    summary: 'Unread notification count of the current user, optionally scoped to one workspace',
    request: { query: NotificationUnreadCountQuerySchema },
    responses: {
      200: {
        description: 'Unread count',
        content: { 'application/json': { schema: NotificationUnreadCountSchema } },
      },
      401: errorResponse('Authentication required'),
      403: errorResponse('The workspace is not a membership of the caller'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/notifications/{id}/read',
    tags: ['notifications'],
    security: sessionAuth,
    summary: 'Mark one notification read; idempotent',
    request: { params: NotificationParams },
    responses: {
      200: {
        description: 'Read acknowledgement',
        content: { 'application/json': { schema: NotificationReadAckSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/notifications/read-all',
    tags: ['notifications'],
    security: sessionAuth,
    summary: 'Mark every unread notification read',
    responses: {
      200: {
        description: 'Number of rows updated',
        content: { 'application/json': { schema: NotificationReadAllSchema } },
      },
      401: errorResponse('Authentication required'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/sources',
    tags: ['study'],
    security: sessionAuth,
    summary: 'Resolved project source set',
    request: { params: ProjectParams },
    responses: {
      200: {
        description: 'Whole repository, selected paths or an empty set',
        content: { 'application/json': { schema: ProjectSourcesSchema } },
      },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/api/projects/{key}/sources',
    tags: ['study'],
    security: sessionAuth,
    summary: 'Replace the project source set; null restores the whole repository',
    request: {
      params: ProjectParams,
      body: { content: { 'application/json': { schema: UpdateProjectSourcesInputSchema } } },
    },
    responses: {
      200: {
        description: 'Resolved source set after the update',
        content: { 'application/json': { schema: ProjectSourcesSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/study',
    tags: ['study'],
    security: sessionAuth,
    summary: 'Latest study run state, source set and refresh blockers',
    request: { params: ProjectParams },
    responses: {
      200: {
        description: 'Latest study overview',
        content: { 'application/json': { schema: StudyOverviewSchema } },
      },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/projects/{key}/study/refresh',
    tags: ['study'],
    security: sessionAuth,
    summary: 'Start a new study run over the saved source set',
    request: { params: ProjectParams },
    responses: {
      201: {
        description: 'New study intent and its run overview',
        content: { 'application/json': { schema: StudyRefreshResultSchema } },
      },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('Source set is empty or a study run is active'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/memory/search',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Hybrid memory search inside one project',
    request: { params: ProjectParams, query: MemorySearchQuerySchema },
    responses: {
      200: {
        description: 'Ranked memory hits',
        content: { 'application/json': { schema: MemorySearchResultSchema } },
      },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/memory/graph',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Project memory graph, served from Postgres when FalkorDB is degraded',
    request: { params: ProjectParams },
    responses: {
      200: { description: 'Memory graph', content: { 'application/json': { schema: MemoryGraphSchema } } },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/projects/{key}/memory/bundle',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Project claims with the most recent decisions',
    request: { params: ProjectParams, query: MemoryBundleQuerySchema },
    responses: {
      200: { description: 'Memory bundle', content: { 'application/json': { schema: MemoryBundleSchema } } },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/memory',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Claims and decisions across the projects of one workspace',
    request: { params: WorkspaceParams, query: MemoryBundleQuerySchema },
    responses: {
      200: { description: 'Workspace memory bundle', content: { 'application/json': { schema: MemoryBundleSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workspaces/{key}/memory/search',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Hybrid memory search across the projects of one workspace',
    request: { params: WorkspaceParams, query: MemorySearchQuerySchema },
    responses: {
      200: {
        description: 'Ranked memory hits across the workspace',
        content: { 'application/json': { schema: MemorySearchResultSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/intents/{id}/memory',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Claims and decisions attached to one intent',
    request: { params: IntentParams },
    responses: {
      200: { description: 'Intent memory bundle', content: { 'application/json': { schema: MemoryBundleSchema } } },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/memory/health',
    tags: ['memory'],
    security: sessionAuth,
    summary: 'Per-service degraded state of the memory backends',
    responses: {
      200: { description: 'Memory service health', content: { 'application/json': { schema: MemoryHealthSchema } } },
      401: errorResponse('Authentication required'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/search',
    tags: ['search'],
    security: sessionAuth,
    summary: 'Search accessible projects, intents, runners and memory claims',
    request: { query: SearchQuerySchema },
    responses: {
      200: { description: 'Grouped search hits', content: { 'application/json': { schema: SearchResponseSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/channels',
    tags: ['channels'],
    security: sessionAuth,
    summary: 'Notification channel settings, preferences, quiet hours and push devices',
    responses: {
      200: {
        description: 'Channel settings with the caller defaults merged',
        content: { 'application/json': { schema: ChannelSettingsSchema } },
      },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/channels',
    tags: ['channels'],
    security: sessionAuth,
    summary: 'Update the preference matrix and quiet hours',
    request: { body: { content: { 'application/json': { schema: UpdateChannelSettingsInputSchema } } } },
    responses: {
      200: {
        description: 'Updated channel settings',
        content: { 'application/json': { schema: ChannelSettingsSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/channels/push/subscriptions',
    tags: ['channels'],
    security: sessionAuth,
    summary: 'Register a Web Push subscription for the caller',
    request: { body: { content: { 'application/json': { schema: PushSubscriptionInputSchema } } } },
    responses: {
      201: {
        description: 'Registered subscription',
        content: { 'application/json': { schema: PushSubscriptionViewSchema } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      409: errorResponse('Subscription limit reached'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/channels/push/subscriptions/{id}',
    tags: ['channels'],
    security: sessionAuth,
    summary: 'Delete one of the caller push subscriptions',
    request: { params: z.object({ id: IdSchema }) },
    responses: {
      200: {
        description: 'Subscription removed',
        content: { 'application/json': { schema: z.object({ removed: z.boolean() }) } },
      },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      404: errorResponse('Subscription not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/channels/telegram/link',
    tags: ['channels'],
    security: sessionAuth,
    summary: 'Issue a single-use Telegram link code',
    responses: {
      200: {
        description: 'Link code and deep link',
        content: { 'application/json': { schema: TelegramLinkCodeSchema } },
      },
      401: errorResponse('Authentication required'),
      429: errorResponse('Too many link codes'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/channels/telegram/link',
    tags: ['channels'],
    security: sessionAuth,
    summary: 'Unlink the caller Telegram account',
    responses: {
      200: {
        description: 'Unlinked state',
        content: { 'application/json': { schema: TelegramLinkStateSchema } },
      },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/webhooks/telegram',
    tags: ['channels'],
    summary: 'Telegram Bot API webhook verified by the shared secret header',
    request: {
      body: { content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } } },
    },
    responses: {
      200: {
        description: 'Update accepted',
        content: { 'application/json': { schema: z.object({ ok: z.literal(true) }) } },
      },
      400: errorResponse('Malformed update'),
      401: errorResponse('Invalid webhook secret'),
      429: errorResponse('Too many updates'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/channels/email/unsubscribe',
    tags: ['channels'],
    summary: 'One-click email opt-out page from a signed mail link',
    request: { query: z.object({ token: z.string() }) },
    responses: {
      200: { description: 'Unsubscribe confirmation page', content: { 'text/html': { schema: z.string() } } },
      400: errorResponse('Invalid token'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/channels/email/unsubscribe',
    tags: ['channels'],
    summary: 'RFC 8058 one-click email opt-out from a signed mail link',
    request: { query: z.object({ token: z.string() }) },
    responses: {
      200: {
        description: 'Email notifications disabled for the caller',
        content: { 'application/json': { schema: UnsubscribeResultSchema } },
      },
      400: errorResponse('Invalid token'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/admin/agents',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'List the agent catalogue',
    request: { query: CatalogListQuerySchema },
    responses: {
      200: { description: 'Agent catalogue page', content: { 'application/json': { schema: AgentListSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/agents',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Create an agent',
    request: { body: { content: { 'application/json': { schema: CreateAgentInputSchema } } } },
    responses: {
      201: { description: 'Agent created', content: { 'application/json': { schema: AgentSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      409: errorResponse('Slug already in use'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/admin/agents/{id}',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Update an agent; the slug cannot change',
    request: {
      params: AgentParams,
      body: { content: { 'application/json': { schema: UpdateAgentInputSchema } } },
    },
    responses: {
      200: { description: 'Agent updated', content: { 'application/json': { schema: AgentSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The fallback agent cannot be disabled'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/agents/{id}',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Delete an agent; the fallback agent is protected',
    request: { params: AgentParams },
    responses: {
      204: { description: 'Agent deleted' },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      409: errorResponse('The fallback agent cannot be deleted'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/agents/{id}/skills/{slug}',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Detach a skill from an agent',
    request: { params: AgentSkillParams },
    responses: {
      204: { description: 'Skill detached' },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/admin/skills',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'List the skill catalogue',
    request: { query: CatalogListQuerySchema },
    responses: {
      200: { description: 'Skill catalogue page', content: { 'application/json': { schema: SkillListSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/skills',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Create a skill',
    request: { body: { content: { 'application/json': { schema: CreateSkillInputSchema } } } },
    responses: {
      201: { description: 'Skill created', content: { 'application/json': { schema: SkillSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      409: errorResponse('Slug already in use'),
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/admin/skills/{id}',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Update a skill; the slug cannot change',
    request: {
      params: SkillParams,
      body: { content: { 'application/json': { schema: UpdateSkillInputSchema } } },
    },
    responses: {
      200: { description: 'Skill updated', content: { 'application/json': { schema: SkillSchema } } },
      400: errorResponse('Validation failed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/skills/{id}/refresh-source',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Fetch the skill body from its source URL and keep the name and description',
    request: { params: SkillParams },
    responses: {
      200: {
        description: 'Skill body updated from its source',
        content: { 'application/json': { schema: SkillSchema } },
      },
      400: errorResponse('The skill has no source URL or the source URL is not allowed'),
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
      502: errorResponse('The source is unavailable or returned invalid content'),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/skills/{id}',
    tags: ['agents'],
    security: sessionAuth,
    summary: 'Delete a skill and its agent bindings',
    request: { params: SkillParams },
    responses: {
      204: { description: 'Skill deleted' },
      401: errorResponse('Authentication required'),
      403: errorResponse('Forbidden'),
      404: errorResponse('Not found'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/workflows',
    tags: ['workflows'],
    summary: 'The two-level workflow catalog',
    security: sessionAuth,
    responses: {
      200: {
        description: 'Intent and task workflows',
        content: { 'application/json': { schema: WorkflowListSchema } },
      },
      401: errorResponse('Authentication required'),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/healthz',
    tags: ['ops'],
    responses: { 200: { description: 'Process is alive' } },
  });
  registry.registerPath({
    method: 'get',
    path: '/readyz',
    tags: ['ops'],
    responses: { 200: { description: 'Database reachable' }, 503: errorResponse('Database unreachable') },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Intentra API',
      version: '0.1.0',
      description: 'Intentra control plane: OIDC identity, projects, members, runners and events.',
    },
    servers: [{ url: '/' }],
    tags: [
      { name: 'auth' },
      { name: 'projects' },
      { name: 'members' },
      { name: 'workspaces' },
      { name: 'intents' },
      { name: 'spec' },
      { name: 'runners' },
      { name: 'events' },
      { name: 'notifications' },
      { name: 'channels' },
      { name: 'memory' },
      { name: 'study' },
      { name: 'read-models' },
      { name: 'workflows' },
      { name: 'search' },
      { name: 'agents' },
      { name: 'ops' },
    ],
  });
}

export type OpenApiDocument = ReturnType<typeof buildOpenApiDocument>;
