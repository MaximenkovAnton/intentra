import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import type {
  Agent,
  CreateAgentBody,
  Skill,
  StackId,
  StageKindValue,
  UpdateAgentInput,
} from "../../api/types"
import { STACK_IDS, STAGE_KINDS } from "../../api/types"
import { Banner, Button, Checkbox, Input, Sheet, Switch, Textarea } from "../../ui/primitives"

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const TITLE_MAX = 120
const ROLE_MAX = 120
const DESCRIPTION_MAX = 500
const GOAL_MAX = 8000
const SKILLS_MAX = 20

export type AgentUpdatePayload = { body: UpdateAgentInput; detach: string[] }

type AgentFormSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  agent?: Agent
  skills: readonly Skill[]
  onCreate: (input: CreateAgentBody) => Promise<void>
  onUpdate: (payload: AgentUpdatePayload) => Promise<void>
  error?: string
  pending?: boolean
}

type Errors = {
  slug?: string
  title?: string
  role?: string
  description?: string
  goal?: string
  skills?: string
}

const toggleValue = <T,>(values: readonly T[], value: T): T[] =>
  values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]

export const AgentFormSheet = ({
  open,
  onOpenChange,
  agent,
  skills,
  onCreate,
  onUpdate,
  error,
  pending,
}: AgentFormSheetProps) => {
  const { t } = useTranslation()
  const [slug, setSlug] = useState("")
  const [title, setTitle] = useState("")
  const [role, setRole] = useState("")
  const [description, setDescription] = useState("")
  const [goal, setGoal] = useState("")
  const [stages, setStages] = useState<StageKindValue[]>([])
  const [stacks, setStacks] = useState<StackId[]>([])
  const [skillSlugs, setSkillSlugs] = useState<string[]>([])
  const [enabled, setEnabled] = useState(true)
  const [errors, setErrors] = useState<Errors>({})
  const wasOpen = useRef(false)

  useEffect(() => {
    if (!open || wasOpen.current) {
      wasOpen.current = open
      return
    }
    setSlug(agent?.slug ?? "")
    setTitle(agent?.title ?? "")
    setRole(agent?.role ?? "")
    setDescription(agent?.description ?? "")
    setGoal(agent?.goal ?? "")
    setStages(agent?.stages ?? [])
    setStacks(agent?.stacks ?? [])
    setSkillSlugs(agent?.skillSlugs ?? [])
    setEnabled(agent?.enabled ?? true)
    setErrors({})
    wasOpen.current = open
  }, [open, agent])

  const clearError = (key: keyof Errors) => {
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const toggleSkill = (skillSlug: string) => {
    if (!skillSlugs.includes(skillSlug) && skillSlugs.length >= SKILLS_MAX) {
      setErrors((current) => ({ ...current, skills: t("agents.form.skillsLimit") }))
      return
    }
    setSkillSlugs((current) => toggleValue(current, skillSlug))
    clearError("skills")
  }

  const validate = (): boolean => {
    const next: Errors = {}
    if (agent === undefined && !SLUG_PATTERN.test(slug.trim())) {
      next.slug = t("agents.form.slugInvalid")
    }
    const trimmedTitle = title.trim()
    if (trimmedTitle === "") next.title = t("agents.form.titleRequired")
    else if (trimmedTitle.length > TITLE_MAX) next.title = t("agents.form.titleTooLong")
    const trimmedRole = role.trim()
    if (trimmedRole === "") next.role = t("agents.form.roleRequired")
    else if (trimmedRole.length > ROLE_MAX) next.role = t("agents.form.roleTooLong")
    if (description.trim().length > DESCRIPTION_MAX) {
      next.description = t("agents.form.descriptionTooLong")
    }
    const trimmedGoal = goal.trim()
    if (trimmedGoal === "") next.goal = t("agents.form.goalRequired")
    else if (trimmedGoal.length > GOAL_MAX) next.goal = t("agents.form.goalTooLong")
    if (skillSlugs.length > SKILLS_MAX) next.skills = t("agents.form.skillsLimit")
    setErrors(next)
    return Object.values(next).every((value) => value === undefined)
  }

  const orderedStages = STAGE_KINDS.filter((stage) => stages.includes(stage))
  const orderedStacks = STACK_IDS.filter((stack) => stacks.includes(stack))
  const orderedSkills = skills
    .map((skill) => skill.slug)
    .filter((skillSlug) => skillSlugs.includes(skillSlug))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!validate()) return
    const trimmedTitle = title.trim()
    const trimmedRole = role.trim()
    const trimmedDescription = description.trim()
    const trimmedGoal = goal.trim()
    try {
      if (agent === undefined) {
        await onCreate({
          slug: slug.trim(),
          title: trimmedTitle,
          role: trimmedRole,
          description: trimmedDescription,
          goal: trimmedGoal,
          stages: orderedStages,
          stacks: orderedStacks,
          skillSlugs: orderedSkills,
          enabled,
        })
      } else {
        const added = orderedSkills.filter((skillSlug) => !agent.skillSlugs.includes(skillSlug))
        const detach = skills
          .map((skill) => skill.slug)
          .filter(
            (skillSlug) => agent.skillSlugs.includes(skillSlug) && !skillSlugs.includes(skillSlug),
          )
        await onUpdate({
          body: {
            title: trimmedTitle,
            role: trimmedRole,
            description: trimmedDescription,
            goal: trimmedGoal,
            stages: orderedStages,
            stacks: orderedStacks,
            enabled,
            skillSlugs: added,
          },
          detach,
        })
      }
      onOpenChange(false)
    } catch {
      return
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        agent === undefined
          ? t("agents.form.createTitle")
          : t("agents.form.editTitle", { title: agent.title })
      }
      closeLabel={t("common.close")}
    >
      <form className="p-screen__section" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {error === undefined ? null : <Banner severity="actionError">{error}</Banner>}
        {agent === undefined ? (
          <Input
            label={t("agents.form.slug")}
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value)
              clearError("slug")
            }}
            error={errors.slug}
            autoComplete="off"
          />
        ) : (
          <p className="p-screen__meta">
            {t("agents.form.slug")}: {agent.slug}
          </p>
        )}
        <Input
          label={t("agents.form.title")}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            clearError("title")
          }}
          error={errors.title}
        />
        <Input
          label={t("agents.form.role")}
          value={role}
          onChange={(event) => {
            setRole(event.target.value)
            clearError("role")
          }}
          error={errors.role}
        />
        <Textarea
          label={t("agents.form.description")}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value)
            clearError("description")
          }}
          error={errors.description}
        />
        <Textarea
          label={t("agents.form.goal")}
          value={goal}
          onChange={(event) => {
            setGoal(event.target.value)
            clearError("goal")
          }}
          error={errors.goal}
        />
        <fieldset className="p-screen__section">
          <legend className="p-field__label">{t("agents.form.stages")}</legend>
          {STAGE_KINDS.map((stage) => (
            <Checkbox
              key={stage}
              checked={stages.includes(stage)}
              onChange={() => {
                setStages((current) => toggleValue(current, stage))
              }}
              label={t(`agents.stages.${stage}`)}
            />
          ))}
        </fieldset>
        <fieldset className="p-screen__section">
          <legend className="p-field__label">{t("agents.form.stacks")}</legend>
          {STACK_IDS.map((stack) => (
            <Checkbox
              key={stack}
              checked={stacks.includes(stack)}
              onChange={() => {
                setStacks((current) => toggleValue(current, stack))
              }}
              label={t(`agents.stacks.${stack}`)}
            />
          ))}
        </fieldset>
        <fieldset className="p-screen__section">
          <legend className="p-field__label">{t("agents.form.skills")}</legend>
          {skills.map((skill) => (
            <Checkbox
              key={skill.id}
              checked={skillSlugs.includes(skill.slug)}
              onChange={() => {
                toggleSkill(skill.slug)
              }}
              label={skill.title}
            />
          ))}
          {errors.skills === undefined ? null : (
            <p className="p-field__error" role="alert">
              {errors.skills}
            </p>
          )}
        </fieldset>
        <Switch
          checked={enabled}
          onChange={setEnabled}
          label={t("agents.form.enabled")}
          disabled={agent?.fallback === true}
        />
        <div className="p-screen__actions">
          <Button type="submit" loading={pending}>
            {t("agents.form.save")}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
