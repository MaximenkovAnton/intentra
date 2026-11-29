export type ProjectRole = "owner" | "editor" | "viewer"

export type ProjectAccess = ProjectRole

const ROLE_RANK: Record<ProjectRole, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
}

export const canEdit = (access: ProjectAccess | null): boolean =>
  access !== null && ROLE_RANK[access] >= ROLE_RANK.editor

export const canManage = (access: ProjectAccess | null): boolean =>
  access !== null && ROLE_RANK[access] >= ROLE_RANK.owner

export const manageRunner = (runnerOwnerId: string, userId: string | undefined): boolean =>
  userId !== undefined && runnerOwnerId === userId
