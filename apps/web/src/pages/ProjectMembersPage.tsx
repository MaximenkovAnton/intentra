import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useMembers } from "../api/queries"
import { Badge, Banner, Button, DataTable, Skeleton } from "../ui/primitives"

export const ProjectMembersPage = ({ projectKey }: { projectKey: string }) => {
  const { t } = useTranslation()
  const members = useMembers(projectKey)
  const apiErrorMessage = useApiErrorMessage()

  return (
    <section className="p-screen__section" aria-labelledby="project-members-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h2 id="project-members-title">{t("projects.members.title")}</h2>
          <p className="p-screen__meta">{t("projects.access.inherited")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Button variant="secondary" size="sm" onClick={() => void members.refetch()}>
            {t("projects.refresh")}
          </Button>
          <a href="/workspace">{t("projects.access.workspaceLink")}</a>
        </div>
      </header>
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
            columns={[
              { key: "name", label: t("projects.members.name") },
              { key: "email", label: t("projects.members.emailColumn") },
              { key: "role", label: t("projects.members.role") },
            ]}
            rows={members.data.items.map((member) => ({
              id: member.userId,
              name: member.name,
              email: member.email,
              role: (
                <Badge tone="neutral">{t(`projects.members.roles.${member.role}`)}</Badge>
              ),
            }))}
            getRowKey={(row) => String(row.id)}
          />
        )
      ) : null}
    </section>
  )
}
