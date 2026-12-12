import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import type { ProjectRef } from "@intentra/contracts"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useCreateWorkspaceIntent } from "../../api/readModels"
import type { IntentPriority } from "../../api/types"
import { titleFromStatement } from "../../pages/workHome"
import { Button } from "../../ui/primitives/Button"
import { Combobox } from "../../ui/primitives/Combobox"
import { Input, Textarea } from "../../ui/primitives/Field"
import { PriorityChip } from "../../ui/primitives/PriorityChip"
import { PRIORITY_LEVELS } from "../../ui/status"

const ALL_PROJECTS = "__all__"
const STATEMENT_MAX_LENGTH = 20_000
const TITLE_MAX_LENGTH = 200

const priorityOptions = (t: (key: string) => string) =>
  PRIORITY_LEVELS.map((level) => ({
    level,
    label: t(`priority.levels.${level}`),
    consequence: t(`priority.consequences.${level}`),
  }))

type ComposerProps = {
  workspaceKey: string
  workspaceName: string
  projects: readonly ProjectRef[]
  offline: boolean
}

export const Composer = ({
  workspaceKey,
  workspaceName,
  projects,
  offline,
}: ComposerProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const apiErrorMessage = useApiErrorMessage()
  const createIntent = useCreateWorkspaceIntent(workspaceKey)
  const [statement, setStatement] = useState("")
  const [title, setTitle] = useState("")
  const [scope, setScope] = useState("")
  const [priority, setPriority] = useState<IntentPriority>("normal")

  const statementValue = statement.trim()
  const priorityLabel = t(`priority.levels.${priority}`)
  const options = priorityOptions(t)
  const scopeOptions = [
    { value: "", label: t("work.composer.scopeAssistant") },
    ...projects.map((project) => ({ value: project.key, label: project.key })),
    { value: ALL_PROJECTS, label: t("work.composer.scopeAll", { count: projects.length }) },
  ]
  const blocked = statementValue === "" || offline

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    const projectKeys =
      scope === ""
        ? undefined
        : scope === ALL_PROJECTS
          ? projects.map((project) => project.key)
          : [scope]
    const trimmedTitle = title.trim()
    const resolvedTitle =
      trimmedTitle === ""
        ? titleFromStatement(statementValue)
        : trimmedTitle.slice(0, TITLE_MAX_LENGTH)
    createIntent.mutate(
      {
        title: resolvedTitle,
        statement: statementValue,
        priority,
        ...(projectKeys === undefined ? {} : { projectKeys }),
      },
      {
        onSuccess: (created) => {
          void navigate({ to: "/intents/$id", params: { id: created.id } })
        },
      },
    )
  }

  return (
    <form className="p-work-composer" onSubmit={handleSubmit} noValidate>
      <p className="p-work-composer__context">
        {t("work.composer.context", { name: workspaceName })}
      </p>
      <Textarea
        id="work-composer-statement"
        label={t("work.composer.statement")}
        value={statement}
        maxLength={STATEMENT_MAX_LENGTH}
        rows={3}
        onChange={(event) => {
          setStatement(event.target.value)
        }}
      />
      <Input
        label={t("work.composer.title")}
        value={title}
        maxLength={TITLE_MAX_LENGTH}
        autoComplete="off"
        onChange={(event) => {
          setTitle(event.target.value)
        }}
      />
      <div className="p-work-composer__meta">
        <Combobox
          label={t("work.composer.scopeLabel")}
          options={scopeOptions}
          value={scope}
          onChange={setScope}
          searchPlaceholder={t("work.composer.scopeSearch")}
          emptyText={t("work.composer.scopeEmpty")}
          className="p-work-composer__scope"
        />
        <PriorityChip
          level={priority}
          label={priorityLabel}
          menuLabel={t("priority.chipLabel", { label: priorityLabel })}
          options={options}
          onChange={(level) => {
            setPriority(level)
          }}
        />
        <Button type="submit" loading={createIntent.isPending} disabled={blocked}>
          {t("work.composer.submit")}
        </Button>
      </div>
      {offline ? (
        <p className="p-work-composer__note" role="status">
          {t("work.composer.offline")}
        </p>
      ) : null}
      {createIntent.isError ? (
        <p className="p-field__error" role="alert">
          {apiErrorMessage(createIntent.error)}
        </p>
      ) : null}
    </form>
  )
}
