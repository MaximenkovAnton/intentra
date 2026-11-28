import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useMeContext } from "../api/readModels"
import type { MeContextProject } from "../api/types"
import { CreateProjectDialog } from "../components/CreateProjectDialog"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import type { Tone } from "../ui/status"
import { Badge, Banner, Button, Card, EmptyState, Skeleton } from "../ui/primitives"

const roleTone = (role: MeContextProject["role"]): Tone => {
  switch (role) {
    case "owner":
      return "info"
    case "admin":
      return "warning"
    default:
      return "neutral"
  }
}

export const ProjectsPage = () => {
  const { t } = useTranslation()
  const context = useMeContext()
  const online = useOnline()
  const [isCreating, setIsCreating] = useState(false)
  const projects = context.data?.projects ?? []

  return (
    <div className="p-screen">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1>{t("projects.title")}</h1>
          <p className="p-screen__meta">{t("projects.subtitle")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Button variant="secondary" onClick={() => void context.refetch()}>
            {t("projects.refresh")}
          </Button>
          <Button onClick={() => setIsCreating(true)}>{t("projects.create")}</Button>
        </div>
      </header>
      <LiveStatusBanner online={online} />
      {context.isError && context.data !== undefined ? (
        <Banner severity="warning">{t("common.staleData")}</Banner>
      ) : null}
      {context.isPending ? (
        <div className="p-screen__cards" aria-busy="true">
          <Skeleton lines={3} />
          <Skeleton lines={3} />
          <Skeleton lines={3} />
        </div>
      ) : null}
      {context.isError && context.data === undefined ? (
        <Banner
          severity="actionError"
          action={
            <Button variant="secondary" size="sm" onClick={() => void context.refetch()}>
              {t("projects.retry")}
            </Button>
          }
        >
          {t("projects.loadError")}
        </Banner>
      ) : null}
      {context.data !== undefined ? (
        projects.length === 0 ? (
          <EmptyState title={t("projects.empty")} description={t("projects.subtitle")} />
        ) : (
          <div className="p-screen__cards">
            {projects.map((project) => (
              <Card
                key={project.key}
                title={
                  <Link to="/projects/$key" params={{ key: project.key }}>
                    {project.name}
                  </Link>
                }
              >
                <div className="p-screen__rows">
                  <p className="p-screen__meta">
                    {t("projects.meta", {
                      members: project.counts.members,
                      runners: project.counts.runners,
                    })}
                  </p>
                  <div className="p-screen__inline">
                    <Badge tone={roleTone(project.role)}>
                      {t(`projects.members.roles.${project.role}`)}
                    </Badge>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}
      {isCreating ? (
        <CreateProjectDialog
          open
          onClose={() => {
            setIsCreating(false)
          }}
        />
      ) : null}
    </div>
  )
}
