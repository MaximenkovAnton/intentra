import { useState } from "react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import {
  useAgents,
  useCreateAgent,
  useCreateSkill,
  useDeleteAgent,
  useDeleteSkill,
  useDetachAgentSkill,
  useMeContext,
  useSetAgentEnabled,
  useSkills,
  useUpdateAgent,
  useUpdateSkill,
} from "../api/readModels"
import type { Agent, CreateAgentBody, CreateSkillInput, Skill, UpdateSkillInput } from "../api/types"
import { AgentFormSheet } from "../components/agents/AgentFormSheet"
import type { AgentUpdatePayload } from "../components/agents/AgentFormSheet"
import { SkillFormSheet } from "../components/agents/SkillFormSheet"
import {
  Badge,
  Banner,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  Skeleton,
  Switch,
  Tabs,
} from "../ui/primitives"

type TabValue = "agents" | "skills"
type AgentFormState = { mode: "create" } | { mode: "edit"; agent: Agent }
type SkillFormState = { mode: "create" } | { mode: "edit"; skill: Skill }
type DeleteTarget = { kind: "agent"; agent: Agent } | { kind: "skill"; skill: Skill }

type Column = {
  key: string
  label: string
  priority?: "primary" | "secondary"
}

export const AgentsPage = () => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  const context = useMeContext()
  const isAdmin = context.data?.user.isAdmin === true
  const agents = useAgents(isAdmin)
  const skills = useSkills(isAdmin)
  const createAgent = useCreateAgent()
  const updateAgent = useUpdateAgent()
  const setAgentEnabled = useSetAgentEnabled()
  const deleteAgent = useDeleteAgent()
  const detachAgentSkill = useDetachAgentSkill()
  const createSkill = useCreateSkill()
  const updateSkill = useUpdateSkill()
  const deleteSkill = useDeleteSkill()
  const [tab, setTab] = useState<TabValue>("agents")
  const [agentForm, setAgentForm] = useState<AgentFormState | null>(null)
  const [skillForm, setSkillForm] = useState<SkillFormState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)

  const agentItems = agents.data?.items ?? []
  const skillItems = skills.data?.items ?? []
  const paged =
    (agents.data !== undefined && agents.data.nextCursor !== null) ||
    (skills.data !== undefined && skills.data.nextCursor !== null)

  const refresh = () => {
    if (!isAdmin) return
    void agents.refetch()
    void skills.refetch()
  }

  const openCreateAgent = () => {
    createAgent.reset()
    setAgentForm({ mode: "create" })
  }

  const openEditAgent = (agent: Agent) => {
    updateAgent.reset()
    detachAgentSkill.reset()
    setAgentForm({ mode: "edit", agent })
  }

  const openCreateSkill = () => {
    createSkill.reset()
    setSkillForm({ mode: "create" })
  }

  const openEditSkill = (skill: Skill) => {
    updateSkill.reset()
    setSkillForm({ mode: "edit", skill })
  }

  const handleCreateAgent = async (input: CreateAgentBody) => {
    await createAgent.mutateAsync(input)
  }

  const handleUpdateAgent = async ({ body, detach }: AgentUpdatePayload) => {
    const target = agentForm?.mode === "edit" ? agentForm.agent : undefined
    if (target === undefined) return
    await updateAgent.mutateAsync({ id: target.id, input: body })
    for (const slug of detach) {
      await detachAgentSkill.mutateAsync({ id: target.id, slug })
    }
  }

  const handleCreateSkill = async (input: CreateSkillInput) => {
    await createSkill.mutateAsync(input)
  }

  const handleUpdateSkill = async (input: UpdateSkillInput) => {
    const target = skillForm?.mode === "edit" ? skillForm.skill : undefined
    if (target === undefined) return
    await updateSkill.mutateAsync({ id: target.id, input })
  }

  const confirmDelete = () => {
    if (deleteTarget === null) return
    if (deleteTarget.kind === "agent") deleteAgent.mutate(deleteTarget.agent.id)
    else deleteSkill.mutate(deleteTarget.skill.id)
    setDeleteTarget(null)
  }

  const actionError =
    setAgentEnabled.isError
      ? setAgentEnabled.error
      : deleteAgent.isError
        ? deleteAgent.error
        : deleteSkill.isError
          ? deleteSkill.error
          : undefined

  const agentFormError =
    agentForm === null
      ? undefined
      : agentForm.mode === "create"
        ? createAgent.isError
          ? apiErrorMessage(createAgent.error)
          : undefined
        : updateAgent.isError
          ? apiErrorMessage(updateAgent.error)
          : detachAgentSkill.isError
            ? apiErrorMessage(detachAgentSkill.error)
            : undefined

  const skillFormError =
    skillForm === null
      ? undefined
      : skillForm.mode === "create"
        ? createSkill.isError
          ? apiErrorMessage(createSkill.error)
          : undefined
        : updateSkill.isError
          ? apiErrorMessage(updateSkill.error)
          : undefined

  const agentColumns: Column[] = [
    { key: "name", label: t("agents.columns.name") },
    { key: "slug", label: t("agents.columns.slug"), priority: "secondary" },
    { key: "stages", label: t("agents.columns.stages"), priority: "secondary" },
    { key: "skills", label: t("agents.columns.skills"), priority: "secondary" },
    { key: "enabled", label: t("agents.columns.enabled") },
    { key: "actions", label: t("agents.columns.actions") },
  ]

  const skillColumns: Column[] = [
    { key: "name", label: t("agents.columns.name") },
    { key: "slug", label: t("agents.columns.slug"), priority: "secondary" },
    { key: "description", label: t("agents.skills.description"), priority: "secondary" },
    { key: "actions", label: t("agents.columns.actions") },
  ]

  const stageLabels = (agent: Agent): string =>
    agent.stages.map((stage) => t(`agents.stages.${stage}`)).join(", ")

  const agentRows = agentItems.map<Record<string, ReactNode>>((agent) => ({
    id: agent.id,
    name: (
      <span className="p-screen__inline">
        <strong>{agent.title}</strong>
        {agent.fallback ? <Badge tone="warning">{t("agents.badge.fallback")}</Badge> : null}
        {agent.builtin ? <Badge tone="neutral">{t("agents.badge.builtin")}</Badge> : null}
      </span>
    ),
    slug: agent.slug,
    stages: stageLabels(agent),
    skills: agent.skillSlugs.join(", "),
    enabled: (
      <Switch
        checked={agent.enabled}
        onChange={(checked) => {
          setAgentEnabled.mutate({ id: agent.id, enabled: checked })
        }}
        label={t("agents.columns.enabled")}
        disabled={agent.fallback}
      />
    ),
    actions: (
      <span className="p-screen__inline">
        <Button variant="secondary" size="sm" onClick={() => openEditAgent(agent)}>
          {t("agents.action.edit")}
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={agent.fallback}
          onClick={() => setDeleteTarget({ kind: "agent", agent })}
        >
          {t("agents.action.delete")}
        </Button>
      </span>
    ),
  }))

  const skillRows = skillItems.map<Record<string, ReactNode>>((skill) => ({
    id: skill.id,
    name: (
      <span className="p-screen__inline">
        <strong>{skill.title}</strong>
        {skill.builtin ? <Badge tone="neutral">{t("agents.badge.builtin")}</Badge> : null}
      </span>
    ),
    slug: skill.slug,
    description: skill.description,
    actions: (
      <span className="p-screen__inline">
        <Button variant="secondary" size="sm" onClick={() => openEditSkill(skill)}>
          {t("agents.action.edit")}
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={() => setDeleteTarget({ kind: "skill", skill })}
        >
          {t("agents.action.delete")}
        </Button>
      </span>
    ),
  }))

  const renderList = (
    isPending: boolean,
    isError: boolean,
    error: unknown,
    rows: Record<string, ReactNode>[],
    columns: Column[],
    emptyTitle: string,
    emptyText: string,
    createLabel: string,
    onCreate: () => void,
  ) => {
    if (isPending) return <Skeleton lines={4} />
    if (isError) {
      return (
        <Banner
          severity="actionError"
          action={
            <Button variant="secondary" size="sm" onClick={refresh}>
              {t("agents.retry")}
            </Button>
          }
        >
          {apiErrorMessage(error)}
        </Banner>
      )
    }
    if (rows.length === 0) {
      return (
        <EmptyState
          title={emptyTitle}
          description={emptyText}
          action={<Button onClick={onCreate}>{createLabel}</Button>}
        />
      )
    }
    return (
      <DataTable
        caption={t("titles.agents")}
        columns={columns}
        rows={rows}
        getRowKey={(row) => String(row.id)}
      />
    )
  }

  const agentsTab = renderList(
    agents.isPending,
    agents.isError,
    agents.error,
    agentRows,
    agentColumns,
    t("agents.empty.agentsTitle"),
    t("agents.empty.agentsText"),
    t("agents.create.agent"),
    openCreateAgent,
  )

  const skillsTab = renderList(
    skills.isPending,
    skills.isError,
    skills.error,
    skillRows,
    skillColumns,
    t("agents.empty.skillsTitle"),
    t("agents.empty.skillsText"),
    t("agents.create.skill"),
    openCreateSkill,
  )

  return (
    <section className="p-screen" aria-labelledby="agents-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1 id="agents-title">{t("titles.agents")}</h1>
          <p className="p-screen__meta">{t("agents.subtitle")}</p>
        </div>
        {isAdmin ? (
          <div className="p-screen__toolbar">
            <Button variant="secondary" size="sm" onClick={refresh}>
              {t("agents.refresh")}
            </Button>
            <Button
              size="sm"
              onClick={tab === "agents" ? openCreateAgent : openCreateSkill}
            >
              {tab === "agents" ? t("agents.create.agent") : t("agents.create.skill")}
            </Button>
          </div>
        ) : null}
      </header>

      {!isAdmin ? (
        <Banner severity="warning">{t("agents.forbidden")}</Banner>
      ) : (
        <>
          {actionError === undefined ? null : (
            <Banner severity="actionError">{apiErrorMessage(actionError)}</Banner>
          )}
          {paged ? <p className="p-screen__meta">{t("agents.firstPageHint")}</p> : null}
          <Tabs
            label={t("titles.agents")}
            value={tab}
            onChange={(value) => {
              setTab(value === "skills" ? "skills" : "agents")
            }}
            items={[
              { value: "agents", label: t("agents.tabs.agents"), content: agentsTab },
              { value: "skills", label: t("agents.tabs.skills"), content: skillsTab },
            ]}
          />
          <AgentFormSheet
            open={agentForm !== null}
            agent={agentForm?.mode === "edit" ? agentForm.agent : undefined}
            skills={skillItems}
            onCreate={handleCreateAgent}
            onUpdate={handleUpdateAgent}
            onOpenChange={(open) => {
              if (!open) setAgentForm(null)
            }}
            error={agentFormError}
            pending={createAgent.isPending || updateAgent.isPending || detachAgentSkill.isPending}
          />
          <SkillFormSheet
            open={skillForm !== null}
            skill={skillForm?.mode === "edit" ? skillForm.skill : undefined}
            onCreate={handleCreateSkill}
            onUpdate={handleUpdateSkill}
            onOpenChange={(open) => {
              if (!open) setSkillForm(null)
            }}
            error={skillFormError}
            pending={createSkill.isPending || updateSkill.isPending}
          />
          <Dialog
            open={deleteTarget !== null}
            onOpenChange={(open) => {
              if (!open) setDeleteTarget(null)
            }}
            title={
              deleteTarget?.kind === "agent"
                ? t("agents.delete.agentTitle")
                : t("agents.delete.skillTitle")
            }
            closeLabel={t("common.close")}
            footer={
              <div className="p-screen__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDeleteTarget(null)
                  }}
                >
                  {t("common.cancel")}
                </Button>
                <Button variant="danger" size="sm" onClick={confirmDelete}>
                  {t("agents.delete.confirm")}
                </Button>
              </div>
            }
          >
            <p>
              {deleteTarget?.kind === "agent"
                ? t("agents.delete.agentText", { title: deleteTarget.agent.title })
                : deleteTarget?.kind === "skill"
                  ? t("agents.delete.skillText", { title: deleteTarget.skill.title })
                  : null}
            </p>
          </Dialog>
        </>
      )}
    </section>
  )
}
