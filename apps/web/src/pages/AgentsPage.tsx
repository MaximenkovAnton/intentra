import { useState } from "react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { formatDateTime } from "../i18n/format"
import { pluralCategory } from "../i18n/plural"
import { formatRelativeTime } from "../i18n/time"
import {
  useAgents,
  useCreateAgent,
  useCreateSkill,
  useDeleteAgent,
  useDeleteSkill,
  useDetachAgentSkill,
  useMeContext,
  useRefreshSkillSource,
  useSetAgentEnabled,
  useSkills,
  useUpdateAgent,
  useUpdateSkill,
} from "../api/readModels"
import type { Agent, CreateAgentBody, CreateSkillInput, Skill, UpdateSkillInput } from "../api/types"
import { AgentFormSheet } from "../components/agents/AgentFormSheet"
import type { AgentUpdatePayload } from "../components/agents/AgentFormSheet"
import { SkillFormSheet } from "../components/agents/SkillFormSheet"
import { IntentRow } from "../components/intent/IntentRow"
import {
  Badge,
  Banner,
  Button,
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

export const AgentsPage = () => {
  const { t, i18n } = useTranslation()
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
  const refreshSkill = useRefreshSkillSource()
  const deleteSkill = useDeleteSkill()
  const [tab, setTab] = useState<TabValue>("agents")
  const [agentForm, setAgentForm] = useState<AgentFormState | null>(null)
  const [skillForm, setSkillForm] = useState<SkillFormState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())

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

  const toggleRow = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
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
          : refreshSkill.isError
            ? refreshSkill.error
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

  const stageLabels = (agent: Agent): string =>
    agent.stages.map((stage) => t(`agents.stages.${stage}`)).join(", ")

  const skillTitles = new Map(skillItems.map((entry) => [entry.slug, entry.title]))

  const toggleLabel = (id: string): string =>
    expanded.has(id) ? t("agents.row.collapse") : t("agents.row.expand")

  const agentRows = agentItems.map((agent) => {
    const open = expanded.has(agent.id)
    return (
      <div className="p-intent-row-item" key={agent.id}>
        <IntentRow
          title={agent.title}
          subtitle={
            <span className="badge-row">
              {agent.fallback ? <Badge tone="warning">{t("agents.badge.fallback")}</Badge> : null}
              {agent.builtin ? <Badge tone="neutral">{t("agents.badge.builtin")}</Badge> : null}
              <span>{agent.role === "" ? "—" : agent.role}</span>
              <span>{agent.description === "" ? "—" : agent.description}</span>
              <span>{stageLabels(agent)}</span>
              {agent.skillSlugs.map((slug) => (
                <Badge key={slug} tone="neutral">
                  {skillTitles.get(slug) ?? slug}
                </Badge>
              ))}
              <span>{t(`agents.row.runs.${pluralCategory(agent.runs)}`, { count: agent.runs })}</span>
            </span>
          }
          actions={
            <span className="badge-row">
              <Button variant="secondary" size="sm" onClick={() => openEditAgent(agent)}>
                {t("agents.action.edit")}
              </Button>
              <Switch
                checked={agent.enabled}
                onChange={(checked) => {
                  setAgentEnabled.mutate({ id: agent.id, enabled: checked })
                }}
                label={t("agents.columns.enabled")}
                disabled={agent.fallback}
              />
            </span>
          }
          time={formatRelativeTime(agent.updatedAt, new Date(), i18n.language)}
          timeTitle={t("agents.row.updated", {
            date: formatDateTime(agent.updatedAt, i18n.language),
          })}
          toggleLabel={toggleLabel(agent.id)}
          expanded={open}
          onToggle={() => toggleRow(agent.id)}
        >
          {open ? (
            <>
              <dl className="p-row-detail">
                <dt>{t("agents.columns.slug")}</dt>
                <dd>{agent.slug}</dd>
                <dt>{t("agents.columns.role")}</dt>
                <dd>{agent.role === "" ? "—" : agent.role}</dd>
                <dt>{t("agents.columns.runs")}</dt>
                <dd>{agent.runs}</dd>
                <dt>{t("agents.columns.stages")}</dt>
                <dd>{stageLabels(agent)}</dd>
                <dt>{t("agents.columns.skills")}</dt>
                <dd>{agent.skillSlugs.length === 0 ? "—" : agent.skillSlugs.join(", ")}</dd>
                <dt>{t("agents.form.goal")}</dt>
                <dd>{agent.goal === "" ? "—" : agent.goal}</dd>
              </dl>
              <div className="p-screen__actions">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={agent.fallback}
                  onClick={() => setDeleteTarget({ kind: "agent", agent })}
                >
                  {t("agents.action.delete")}
                </Button>
              </div>
            </>
          ) : undefined}
        </IntentRow>
      </div>
    )
  })

  const skillRows = skillItems.map((skill) => {
    const open = expanded.has(skill.id)
    return (
      <div className="p-intent-row-item" key={skill.id}>
        <IntentRow
          title={skill.title}
          subtitle={
            <span className="badge-row">
              {skill.builtin ? <Badge tone="neutral">{t("agents.badge.builtin")}</Badge> : null}
              <span>{skill.description === "" ? "—" : skill.description}</span>
            </span>
          }
          toggleLabel={toggleLabel(skill.id)}
          expanded={open}
          onToggle={() => toggleRow(skill.id)}
        >
          {open ? (
            <>
              <dl className="p-row-detail">
                <dt>{t("agents.skills.slug")}</dt>
                <dd>{skill.slug}</dd>
                <dt>{t("agents.skills.description")}</dt>
                <dd>{skill.description === "" ? "—" : skill.description}</dd>
                <dt>{t("agents.skills.sourceUrl")}</dt>
                <dd>
                  {skill.sourceUrl === null ? (
                    "—"
                  ) : (
                    <a href={skill.sourceUrl} target="_blank" rel="noreferrer">
                      {skill.sourceUrl}
                    </a>
                  )}
                </dd>
                <dt>{t("agents.skills.sourceUpdatedAt")}</dt>
                <dd>
                  {skill.sourceUpdatedAt === null
                    ? "—"
                    : formatDateTime(skill.sourceUpdatedAt, i18n.language)}
                </dd>
                <dt>{t("agents.skills.body")}</dt>
                <dd className="p-row-detail__body">{skill.body === "" ? "—" : skill.body}</dd>
              </dl>
              <div className="p-screen__actions">
                {skill.sourceUrl === null ? null : (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={refreshSkill.isPending && refreshSkill.variables === skill.id}
                    onClick={() => refreshSkill.mutate(skill.id)}
                  >
                    {t("agents.skills.refreshSource")}
                  </Button>
                )}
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
              </div>
            </>
          ) : undefined}
        </IntentRow>
      </div>
    )
  })

  const renderList = (
    isPending: boolean,
    isError: boolean,
    error: unknown,
    hasItems: boolean,
    list: ReactNode,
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
    if (!hasItems) {
      return (
        <EmptyState
          title={emptyTitle}
          description={emptyText}
          action={<Button onClick={onCreate}>{createLabel}</Button>}
        />
      )
    }
    return list
  }

  const agentsTab = renderList(
    agents.isPending,
    agents.isError,
    agents.error,
    agentItems.length > 0,
    <div className="p-intent-row-list">{agentRows}</div>,
    t("agents.empty.agentsTitle"),
    t("agents.empty.agentsText"),
    t("agents.create.agent"),
    openCreateAgent,
  )

  const skillsTab = renderList(
    skills.isPending,
    skills.isError,
    skills.error,
    skillItems.length > 0,
    <div className="p-intent-row-list">{skillRows}</div>,
    t("agents.empty.skillsTitle"),
    t("agents.empty.skillsText"),
    t("agents.create.skill"),
    openCreateSkill,
  )

  return (
    <section className="p-screen" aria-labelledby="agents-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <p className="p-screen__meta">{t("agents.eyebrow")}</p>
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
        <EmptyState
          title={t("agents.forbidden")}
          description={t("agents.forbiddenHint")}
        />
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
