import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useMembers, useRemoveMember } from "../api/queries"
import { canManage } from "../auth/permissions"
import { AddMemberForm } from "../components/AddMemberForm"
import { Badge, Banner, Button, DataTable, Skeleton } from "../ui/primitives"
import { useProjectContext } from "./ProjectShellPage"

export const ProjectMembersPage = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()
  const members = useMembers(projectKey)
  const context = useProjectContext(projectKey)
  const removeMember = useRemoveMember()
  const apiErrorMessage = useApiErrorMessage()
  const manage = canManage(context.access)

  const refresh = () => {
    void members.refetch()
    void context.query.refetch()
  }

  const columns = [
    { key: "name", label: t("projects.members.name") },
    { key: "email", label: t("projects.members.emailColumn") },
    { key: "role", label: t("projects.members.role") },
    ...(manage ? [{ key: "actions", label: t("projects.members.remove") }] : []),
  ]

  return (
    <section className="p-screen__section" aria-labelledby="project-members-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h2 id="project-members-title">{t("projects.members.title")}</h2>
        </div>
        <div className="p-screen__toolbar">
          <Button variant="secondary" size="sm" onClick={refresh}>
            {t("projects.refresh")}
          </Button>
        </div>
      </header>
      {manage ? (
        <AddMemberForm projectKey={projectKey} />
      ) : (
        <p className="p-screen__meta">{t("projects.members.readOnly")}</p>
      )}
      {members.isPending ? <Skeleton lines={3} /> : null}
      {members.isError ? (
        <Banner
          severity="actionError"
          action={
            <Button variant="secondary" size="sm" onClick={() => void members.refetch()}>
              {t("projects.retry")}
            </Button>
          }
        >
          {apiErrorMessage(members.error)}
        </Banner>
      ) : null}
      {members.isSuccess ? (
        members.data.items.length === 0 ? (
          <p className="p-screen__meta">{t("projects.members.empty")}</p>
        ) : (
          <DataTable
            caption={t("projects.members.title")}
            columns={columns}
            rows={members.data.items.map((member) => ({
              id: member.userId,
              name: member.name,
              email: member.email,
              role: (
                <Badge tone="neutral">{t(`projects.members.roles.${member.role}`)}</Badge>
              ),
              actions: manage ? (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={removeMember.isPending}
                  onClick={() =>
                    removeMember.mutate({ key: projectKey, userId: member.userId })
                  }
                >
                  {t("projects.members.remove")}
                </Button>
              ) : null,
            }))}
            getRowKey={(row) => String(row.id)}
          />
        )
      ) : null}
      {removeMember.isError ? (
        <Banner severity="actionError">{apiErrorMessage(removeMember.error)}</Banner>
      ) : null}
    </section>
  )
}
