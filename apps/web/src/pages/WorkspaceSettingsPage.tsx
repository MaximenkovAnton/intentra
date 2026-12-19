import { Link, useNavigate } from "@tanstack/react-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { ApiRequestError } from "../api/errors"
import {
  useDeleteWorkspace,
  useLeaveWorkspace,
  useProjects,
  useRemoveWorkspaceMember,
  useRevokeInvitation,
  useUpdateWorkspace,
  useUpdateWorkspaceMember,
  useWorkspace,
  useWorkspaceInvitations,
  useWorkspaceMembers,
} from "../api/queries"
import { useMeContext } from "../api/readModels"
import { canManage } from "../auth/permissions"
import type { ProjectRole } from "../auth/permissions"
import { InviteMemberSheet } from "../components/workspace/InviteMemberSheet"
import { formatDateTime } from "../i18n/format"
import type { Tone } from "../ui/status"
import {
  Badge,
  Banner,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  InlineEdit,
  Input,
  Segmented,
  Skeleton,
} from "../ui/primitives"

const WORKSPACE_KEY_PATTERN = /^[a-z][a-z0-9-]{1,31}$/

const roleTone = (role: ProjectRole): Tone => (role === "owner" ? "info" : "neutral")

const invitationTone = (status: "pending" | "accepted" | "expired" | "revoked"): Tone => {
  if (status === "accepted") return "success"
  if (status === "pending") return "info"
  return "neutral"
}

const isRole = (value: string): value is ProjectRole =>
  value === "owner" || value === "editor" || value === "viewer"

export const WorkspaceSettingsPage = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const context = useMeContext()
  const contextKey = context.data?.activeWorkspace?.key ?? ""
  const workspace = useWorkspace(contextKey)
  const workspaceKey = workspace.data?.key ?? contextKey
  const owner = canManage(workspace.data?.role ?? null)
  const members = useWorkspaceMembers(workspaceKey)
  const invitations = useWorkspaceInvitations(workspaceKey, owner)
  const projects = useProjects()
  const updateWorkspace = useUpdateWorkspace()
  const updateMember = useUpdateWorkspaceMember()
  const removeMember = useRemoveWorkspaceMember()
  const revokeInvitation = useRevokeInvitation()
  const leaveWorkspace = useLeaveWorkspace()
  const deleteWorkspace = useDeleteWorkspace()
  const navigate = useNavigate()
  const apiErrorMessage = useApiErrorMessage()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [saveError, setSaveError] = useState<string | undefined>(undefined)
  const [memberToRemove, setMemberToRemove] = useState<{
    userId: string
    name: string
  } | null>(null)
  const [invitationToRevoke, setInvitationToRevoke] = useState<{ id: string } | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteKey, setDeleteKey] = useState("")
  const deleteCancelRef = useRef<HTMLButtonElement>(null)

  const role = workspace.data?.role ?? null
  const roleLabel = role === null ? t("common.notAvailable") : t(`workspace.switcher.roles.${role}`)
  const workspaceProjects = (projects.data?.items ?? []).filter(
    (project) => project.workspaceKey === workspaceKey,
  )

  const saveName = async (next: string): Promise<void> => {
    const trimmed = next.trim()
    if (trimmed === "") {
      setSaveError(t("workspace.settings.errors.nameRequired"))
      throw new Error("invalid name")
    }
    setSaveError(undefined)
    try {
      await updateWorkspace.mutateAsync({ key: workspaceKey, input: { name: trimmed } })
    } catch (error) {
      setSaveError(t("workspace.settings.errors.saveFailed"))
      throw error
    }
  }

  const saveKey = async (next: string): Promise<void> => {
    const trimmed = next.trim()
    if (!WORKSPACE_KEY_PATTERN.test(trimmed)) {
      setSaveError(t("workspace.settings.errors.keyInvalid"))
      throw new Error("invalid key")
    }
    setSaveError(undefined)
    try {
      await updateWorkspace.mutateAsync({ key: workspaceKey, input: { key: trimmed } })
    } catch (error) {
      setSaveError(t("workspace.settings.errors.saveFailed"))
      throw error
    }
  }

  const saveReservedShare = async (next: string): Promise<void> => {
    const parsed = Number(next.trim())
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      setSaveError(t("workspace.settings.errors.shareInvalid"))
      throw new Error("invalid share")
    }
    setSaveError(undefined)
    try {
      await updateWorkspace.mutateAsync({
        key: workspaceKey,
        input: { reservedInteractiveShare: parsed },
      })
    } catch (error) {
      setSaveError(t("workspace.settings.errors.saveFailed"))
      throw error
    }
  }

  const roleOptions = (): readonly { value: string; label: string }[] => [
    { value: "owner", label: t("workspace.switcher.roles.owner") },
    { value: "editor", label: t("workspace.switcher.roles.editor") },
    { value: "viewer", label: t("workspace.switcher.roles.viewer") },
  ]

  const confirmRemoveMember = () => {
    if (memberToRemove === null) return
    removeMember.mutate(
      { key: workspaceKey, userId: memberToRemove.userId },
      {
        onSuccess: () => {
          setMemberToRemove(null)
        },
      },
    )
  }

  const confirmRevokeInvitation = () => {
    if (invitationToRevoke === null) return
    revokeInvitation.mutate(
      { key: workspaceKey, invitationId: invitationToRevoke.id },
      {
        onSuccess: () => {
          setInvitationToRevoke(null)
        },
      },
    )
  }

  const closeLeave = () => {
    setLeaveOpen(false)
    leaveWorkspace.reset()
  }

  const confirmLeave = async () => {
    try {
      await leaveWorkspace.mutateAsync(workspaceKey)
    } catch {
      // The mutation error stays visible in the confirmation dialog.
      return
    }
    setLeaveOpen(false)
    await context.refetch().catch(() => undefined)
    void navigate({ to: "/work" })
  }

  const closeDelete = () => {
    setDeleteOpen(false)
    setDeleteKey("")
    deleteWorkspace.reset()
  }

  const confirmDelete = async () => {
    if (workspace.data === undefined || deleteKey.trim() !== workspace.data.key) return
    try {
      await deleteWorkspace.mutateAsync(workspaceKey)
    } catch {
      // The mutation error stays visible in the confirmation dialog.
      return
    }
    setDeleteOpen(false)
    setDeleteKey("")
    await context.refetch().catch(() => undefined)
    void navigate({ to: "/work" })
  }

  const leaveError =
    leaveWorkspace.isError
      ? leaveWorkspace.error instanceof ApiRequestError &&
        leaveWorkspace.error.code === "CONFLICT"
        ? t("workspace.settings.danger.leaveConfirm.lastOwner")
        : apiErrorMessage(leaveWorkspace.error)
      : undefined
  const deleteError = deleteWorkspace.isError
    ? apiErrorMessage(deleteWorkspace.error)
    : undefined

  return (
    <section className="p-screen" aria-labelledby="workspace-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <p className="p-screen__meta">{t("workspace.settings.eyebrow")}</p>
          <h1 id="workspace-title">
            {t("workspace.settings.title", { name: workspace.data?.name ?? "" })}
          </h1>
          <p className="p-screen__meta">
            {t("workspace.settings.meta", { key: workspaceKey, role: roleLabel })}
          </p>
        </div>
        {owner ? (
          <div className="p-screen__toolbar">
            <Button
              onClick={() => {
                setInviteOpen(true)
              }}
            >
              {t("workspace.invite.button")}
            </Button>
          </div>
        ) : null}
      </header>

      {workspace.isPending ? (
        <div className="p-screen__cards" aria-busy="true">
          <Skeleton lines={4} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {workspace.isError ? (
        <Banner
          severity="actionError"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void workspace.refetch()
                void context.refetch()
              }}
            >
              {t("workspace.settings.retry")}
            </Button>
          }
        >
          {t("workspace.settings.loadError")}
        </Banner>
      ) : null}

      {workspace.data === undefined ? null : (
        <>
          {owner ? null : (
            <p className="p-screen__meta">{t("workspace.settings.readOnly")}</p>
          )}

          <Card title={t("workspace.settings.sections.settings")}>
            {owner ? (
              <div className="p-screen__rows">
                <div className="p-screen__inline">
                  <span className="p-screen__meta">{t("workspace.settings.fields.name")}</span>
                  <InlineEdit
                    label={t("workspace.settings.fields.name")}
                    value={workspace.data.name}
                    onSave={saveName}
                    saveLabel={t("common.save")}
                    cancelLabel={t("common.cancel")}
                    error={saveError}
                  />
                </div>
                <div className="p-screen__inline">
                  <span className="p-screen__meta">{t("workspace.settings.fields.key")}</span>
                  <InlineEdit
                    label={t("workspace.settings.fields.key")}
                    value={workspace.data.key}
                    onSave={saveKey}
                    saveLabel={t("common.save")}
                    cancelLabel={t("common.cancel")}
                    error={saveError}
                  />
                </div>
                <div className="p-screen__inline">
                  <span className="p-screen__meta">
                    {t("workspace.settings.fields.reservedShare")}
                  </span>
                  <InlineEdit
                    label={t("workspace.settings.fields.reservedShare")}
                    value={String(workspace.data.reservedInteractiveShare)}
                    onSave={saveReservedShare}
                    saveLabel={t("common.save")}
                    cancelLabel={t("common.cancel")}
                    error={saveError}
                  />
                </div>
              </div>
            ) : (
              <dl className="facts">
                <dt>{t("workspace.settings.fields.name")}</dt>
                <dd>{workspace.data.name}</dd>
                <dt>{t("workspace.settings.fields.key")}</dt>
                <dd>{workspace.data.key}</dd>
                <dt>{t("workspace.settings.fields.reservedShare")}</dt>
                <dd>{workspace.data.reservedInteractiveShare}</dd>
              </dl>
            )}
          </Card>

          <Card title={t("workspace.settings.sections.members")}>
            {members.isPending ? <Skeleton lines={3} /> : null}
            {members.isError ? (
              <Banner
                severity="actionError"
                action={
                  <Button variant="secondary" size="sm" onClick={() => void members.refetch()}>
                    {t("workspace.settings.retry")}
                  </Button>
                }
              >
                {apiErrorMessage(members.error)}
              </Banner>
            ) : null}
            {members.isSuccess ? (
              members.data.items.length === 0 ? (
                <p className="p-screen__meta">{t("workspace.settings.members.empty")}</p>
              ) : (
                <DataTable
                  caption={t("workspace.settings.sections.members")}
                  columns={[
                    { key: "name", label: t("workspace.settings.members.name") },
                    { key: "email", label: t("workspace.settings.members.email") },
                    { key: "role", label: t("workspace.settings.members.role") },
                    ...(owner
                      ? [{ key: "actions", label: t("workspace.settings.members.remove") }]
                      : []),
                  ]}
                  rows={members.data.items.map((member) => ({
                    id: member.userId,
                    name: member.name,
                    email: member.email,
                    role: owner ? (
                      <Segmented
                        label={t("workspace.settings.members.changeRole", { name: member.name })}
                        value={member.role}
                        onChange={(next) => {
                          if (isRole(next)) {
                            updateMember.mutate({
                              key: workspaceKey,
                              userId: member.userId,
                              input: { role: next },
                            })
                          }
                        }}
                        options={roleOptions()}
                      />
                    ) : (
                      <Badge tone={roleTone(member.role)}>
                        {t(`workspace.switcher.roles.${member.role}`)}
                      </Badge>
                    ),
                    actions: owner ? (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          removeMember.reset()
                          setMemberToRemove({ userId: member.userId, name: member.name })
                        }}
                      >
                        {t("workspace.settings.members.remove")}
                      </Button>
                    ) : null,
                  }))}
                  getRowKey={(row) => String(row.id)}
                />
              )
            ) : null}
            {updateMember.isError ? (
              <Banner severity="actionError">{apiErrorMessage(updateMember.error)}</Banner>
            ) : null}
            {removeMember.isError && memberToRemove === null ? (
              <Banner severity="actionError">{apiErrorMessage(removeMember.error)}</Banner>
            ) : null}
          </Card>

          {owner ? (
            <Card title={t("workspace.settings.sections.invitations")}>
              {invitations.isPending ? <Skeleton lines={3} /> : null}
              {invitations.isError ? (
                <Banner
                  severity="actionError"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void invitations.refetch()}
                    >
                      {t("workspace.settings.retry")}
                    </Button>
                  }
                >
                  {apiErrorMessage(invitations.error)}
                </Banner>
              ) : null}
              {invitations.isSuccess ? (
                invitations.data.items.length === 0 ? (
                  <p className="p-screen__meta">{t("workspace.settings.invitations.empty")}</p>
                ) : (
                  <DataTable
                    caption={t("workspace.settings.sections.invitations")}
                    columns={[
                      { key: "email", label: t("workspace.settings.invitations.email") },
                      { key: "role", label: t("workspace.settings.invitations.role") },
                      { key: "status", label: t("workspace.settings.invitations.status") },
                      { key: "expiresAt", label: t("workspace.settings.invitations.expiresAt") },
                      { key: "actions", label: t("workspace.settings.invitations.revoke") },
                    ]}
                    rows={invitations.data.items.map((invitation) => ({
                      id: invitation.id,
                      email:
                        invitation.email ?? t("workspace.settings.invitations.linkOnly"),
                      role: (
                        <Badge tone={roleTone(invitation.role)}>
                          {t(`workspace.switcher.roles.${invitation.role}`)}
                        </Badge>
                      ),
                      status: (
                        <Badge tone={invitationTone(invitation.status)}>
                          {t(`workspace.settings.invitations.statuses.${invitation.status}`)}
                        </Badge>
                      ),
                      expiresAt: formatDateTime(invitation.expiresAt, locale),
                      actions:
                        invitation.status === "pending" ? (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              revokeInvitation.reset()
                              setInvitationToRevoke({ id: invitation.id })
                            }}
                          >
                            {t("workspace.settings.invitations.revoke")}
                          </Button>
                        ) : null,
                    }))}
                    getRowKey={(row) => String(row.id)}
                  />
                )
              ) : null}
              {revokeInvitation.isError && invitationToRevoke === null ? (
                <Banner severity="actionError">{apiErrorMessage(revokeInvitation.error)}</Banner>
              ) : null}
              {inviteOpen ? (
                <InviteMemberSheet
                  open
                  workspaceKey={workspaceKey}
                  onClose={() => {
                    setInviteOpen(false)
                  }}
                />
              ) : null}
            </Card>
          ) : null}

          <Card title={t("workspace.settings.sections.projects")}>
            {projects.isPending ? <Skeleton lines={3} /> : null}
            {projects.isError ? (
              <Banner
                severity="actionError"
                action={
                  <Button variant="secondary" size="sm" onClick={() => void projects.refetch()}>
                    {t("workspace.settings.retry")}
                  </Button>
                }
              >
                {apiErrorMessage(projects.error)}
              </Banner>
            ) : null}
            {projects.isSuccess ? (
              workspaceProjects.length === 0 ? (
                <EmptyState
                  title={t("workspace.settings.projects.empty")}
                  description={t("workspace.settings.projects.emptyHint")}
                />
              ) : (
                <ul className="p-screen__rows">
                  {workspaceProjects.map((project) => (
                    <li key={project.key} className="p-list-row">
                      <Link
                        className="p-list-row__title"
                        to="/projects/$key"
                        params={{ key: project.key }}
                      >
                        {project.name}
                      </Link>
                      <span className="p-list-row__meta">{project.defaultBranch}</span>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </Card>

          <Card title={t("workspace.settings.danger.title")}>
            <div className="p-screen__rows">
              <div>
                <p>{t("workspace.settings.danger.leaveHint")}</p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    leaveWorkspace.reset()
                    setLeaveOpen(true)
                  }}
                >
                  {t("workspace.settings.danger.leave")}
                </Button>
              </div>
              {owner ? (
                <div>
                  <p>{t("workspace.settings.danger.deleteHint")}</p>
                  <Button
                    variant="danger"
                    onClick={() => {
                      deleteWorkspace.reset()
                      setDeleteKey("")
                      setDeleteOpen(true)
                    }}
                  >
                    {t("workspace.settings.danger.delete")}
                  </Button>
                </div>
              ) : null}
            </div>
          </Card>

          {leaveOpen ? (
            <ConfirmDialog
              open
              onOpenChange={(next) => {
                if (!next) closeLeave()
              }}
              title={t("workspace.settings.danger.leaveConfirm.title", {
                name: workspace.data.name,
              })}
              closeLabel={t("common.close")}
              confirmLabel={t("workspace.settings.danger.leaveConfirm.confirm")}
              cancelLabel={t("workspace.settings.danger.leaveConfirm.cancel")}
              onConfirm={() => {
                void confirmLeave()
              }}
              confirmVariant="danger"
              pending={leaveWorkspace.isPending}
              error={leaveError}
            >
              <p>{t("workspace.settings.danger.leaveConfirm.consequence")}</p>
            </ConfirmDialog>
          ) : null}

          {deleteOpen ? (
            <Dialog
              open
              onOpenChange={(next) => {
                if (!next) closeDelete()
              }}
              title={t("workspace.settings.danger.deleteConfirm.title", {
                name: workspace.data.name,
              })}
              closeLabel={t("common.close")}
              size="md"
              initialFocusRef={deleteCancelRef}
              footer={
                <>
                  <Button
                    ref={deleteCancelRef}
                    variant="secondary"
                    disabled={deleteWorkspace.isPending}
                    onClick={closeDelete}
                  >
                    {t("workspace.settings.danger.deleteConfirm.cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    loading={deleteWorkspace.isPending}
                    disabled={
                      deleteKey.trim() !== workspace.data.key || deleteWorkspace.isPending
                    }
                    onClick={() => {
                      void confirmDelete()
                    }}
                  >
                    {t("workspace.settings.danger.deleteConfirm.confirm")}
                  </Button>
                </>
              }
            >
              <p>
                {t("workspace.settings.danger.deleteConfirm.consequence", {
                  name: workspace.data.name,
                  projects: workspace.data.counts.projects,
                })}
              </p>
              <Input
                label={t("workspace.settings.danger.deleteConfirm.inputLabel", {
                  key: workspace.data.key,
                })}
                placeholder={t("workspace.settings.danger.deleteConfirm.inputPlaceholder", {
                  key: workspace.data.key,
                })}
                value={deleteKey}
                onChange={(event) => setDeleteKey(event.target.value)}
                autoComplete="off"
              />
              {deleteError === undefined ? null : (
                <p className="field__error" role="alert">
                  {deleteError}
                </p>
              )}
            </Dialog>
          ) : null}

          {memberToRemove === null ? null : (
            <ConfirmDialog
              open
              onOpenChange={(next) => {
                if (!next) setMemberToRemove(null)
              }}
              title={t("workspace.settings.members.removeConfirm.title")}
              closeLabel={t("common.close")}
              confirmLabel={t("workspace.settings.members.removeConfirm.confirm")}
              cancelLabel={t("workspace.settings.members.removeConfirm.cancel")}
              onConfirm={confirmRemoveMember}
              confirmVariant="danger"
              pending={removeMember.isPending}
              error={removeMember.isError ? apiErrorMessage(removeMember.error) : undefined}
            >
              <p>
                {t("workspace.settings.members.removeConfirm.consequence", {
                  name: memberToRemove.name,
                })}
              </p>
            </ConfirmDialog>
          )}

          {invitationToRevoke === null ? null : (
            <ConfirmDialog
              open
              onOpenChange={(next) => {
                if (!next) setInvitationToRevoke(null)
              }}
              title={t("workspace.settings.invitations.revokeConfirm.title")}
              closeLabel={t("common.close")}
              confirmLabel={t("workspace.settings.invitations.revokeConfirm.confirm")}
              cancelLabel={t("workspace.settings.invitations.revokeConfirm.cancel")}
              onConfirm={confirmRevokeInvitation}
              confirmVariant="danger"
              pending={revokeInvitation.isPending}
              error={revokeInvitation.isError ? apiErrorMessage(revokeInvitation.error) : undefined}
            >
              <p>{t("workspace.settings.invitations.revokeConfirm.consequence")}</p>
            </ConfirmDialog>
          )}
        </>
      )}
    </section>
  )
}
