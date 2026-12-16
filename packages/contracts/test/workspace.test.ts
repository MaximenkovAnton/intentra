import { describe, expect, it } from 'vitest';
import {
  AddMemberInputSchema,
  CreateProjectInputSchema,
  CreateWorkspaceInputSchema,
  MeContextSchema,
  MeSchema,
  MemberListSchema,
  MemberSchema,
  ProjectKeySchema,
  ProjectSchema,
  SetActiveWorkspaceInputSchema,
  UpdateWorkspaceInputSchema,
  WorkspaceDetailSchema,
  WorkspaceKeySchema,
  WorkspaceListSchema,
  WorkspaceRefSchema,
  WorkspaceRoleSchema,
  WorkspaceSchema,
} from '../src/index.js';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const WORKSPACE_ID = '00000000-0000-4000-8000-000000000002';
const PROJECT_ID = '00000000-0000-4000-8000-000000000003';
const CREATED_AT = '2026-12-10T10:00:00.000Z';

const workspace = {
  id: WORKSPACE_ID,
  key: 'default',
  name: 'Пространство',
  reservedInteractiveShare: 20,
  createdAt: CREATED_AT,
};

const workspaceRef = { key: 'default', name: 'Пространство', role: 'owner', projectCount: 1 };

const me = {
  id: USER_ID,
  email: 'member@example.com',
  name: 'Member',
  avatarUrl: null,
  locale: 'en',
  isAdmin: false,
  theme: 'dark',
  density: 'comfortable',
  timezone: null,
  activeProject: 'alpha',
  activeWorkspace: 'default',
};

const project = {
  id: PROJECT_ID,
  key: 'alpha',
  name: 'Alpha',
  description: null,
  repoUrl: null,
  defaultBranch: 'main',
  workspaceId: WORKSPACE_ID,
  workspaceKey: 'default',
  createdBy: USER_ID,
  createdAt: CREATED_AT,
  archivedAt: null,
  lastActivityAt: CREATED_AT,
  health: {
    state: 'ready',
    onlineRunners: 1,
    totalRunners: 1,
    activeJobs: 0,
    failedChecks: 0,
  },
};

describe('workspace contracts', () => {
  it('parses the workspace and me-context contracts', () => {
    expect(WorkspaceKeySchema).toBe(ProjectKeySchema);
    expect(WorkspaceKeySchema.safeParse('default').success).toBe(true);
    expect(WorkspaceKeySchema.safeParse('Default').success).toBe(false);

    expect(WorkspaceRoleSchema.options).toEqual(['owner', 'editor', 'viewer']);
    expect(WorkspaceRoleSchema.safeParse('owner').success).toBe(true);
    expect(WorkspaceRoleSchema.safeParse('admin').success).toBe(false);

    expect(WorkspaceRefSchema.parse(workspaceRef)).toEqual(workspaceRef);
    expect(WorkspaceRefSchema.safeParse({ key: 'default', name: 'Пространство' }).success).toBe(false);
    expect(WorkspaceSchema.parse(workspace)).toEqual(workspace);
    expect(WorkspaceDetailSchema.parse({ ...workspace, role: 'owner', counts: { projects: 0, members: 1 } })).toEqual({
      ...workspace,
      role: 'owner',
      counts: { projects: 0, members: 1 },
    });
    expect(WorkspaceDetailSchema.safeParse({ ...workspace, role: 'owner' }).success).toBe(false);
    expect(WorkspaceListSchema.parse({ items: [workspaceRef] })).toEqual({ items: [workspaceRef] });
    expect(WorkspaceListSchema.parse({ items: [] })).toEqual({ items: [] });

    expect(CreateWorkspaceInputSchema.parse({ key: 'default', name: 'Пространство' })).toEqual({
      key: 'default',
      name: 'Пространство',
    });
    expect(CreateWorkspaceInputSchema.safeParse({ key: 'default', name: '' }).success).toBe(false);
    expect(UpdateWorkspaceInputSchema.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' });
    expect(UpdateWorkspaceInputSchema.safeParse({ name: '' }).success).toBe(false);
    expect(UpdateWorkspaceInputSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(SetActiveWorkspaceInputSchema.parse({ workspaceKey: 'default' })).toEqual({ workspaceKey: 'default' });
    expect(SetActiveWorkspaceInputSchema.safeParse({ workspaceKey: 'No Space' }).success).toBe(false);

    expect(MeSchema.parse(me).activeWorkspace).toBe('default');
    expect(MeSchema.parse({ ...me, activeWorkspace: null }).activeWorkspace).toBeNull();
    expect(MeSchema.safeParse({ ...me, activeWorkspace: undefined }).success).toBe(false);

    const context = {
      user: me,
      workspaces: [workspaceRef],
      activeWorkspace: workspaceRef,
      activeProject: { id: PROJECT_ID, key: 'alpha', name: 'Alpha', role: 'owner' },
      projects: [],
    };
    const parsed = MeContextSchema.parse(context);
    expect(parsed.workspaces).toEqual([workspaceRef]);
    expect(parsed.activeWorkspace).toEqual(workspaceRef);
    expect(MeContextSchema.parse({ ...context, activeWorkspace: null }).activeWorkspace).toBeNull();
    expect(MeContextSchema.parse({ ...context, workspaces: [], activeWorkspace: null }).workspaces).toEqual([]);
    expect(MeContextSchema.safeParse({ user: me, activeProject: null, projects: [] }).success).toBe(false);

    expect(ProjectSchema.parse(project).workspaceId).toBe(WORKSPACE_ID);
    expect(ProjectSchema.safeParse({ ...project, workspaceId: undefined }).success).toBe(false);
    expect(CreateProjectInputSchema.parse({ key: 'alpha', name: 'Alpha', workspaceKey: 'default' }).workspaceKey).toBe(
      'default',
    );
    expect(CreateProjectInputSchema.parse({ key: 'alpha', name: 'Alpha' }).workspaceKey).toBeUndefined();

    const member = { userId: USER_ID, email: 'dev@example.com', name: 'Dev', role: 'editor', createdAt: CREATED_AT };
    expect(MemberSchema.parse(member)).toEqual(member);
    expect(AddMemberInputSchema.parse({ email: 'dev@example.com', role: 'viewer' })).toEqual({
      email: 'dev@example.com',
      role: 'viewer',
    });
    expect(MemberListSchema.parse({ items: [member], nextCursor: null }).items).toHaveLength(1);
  });
});
