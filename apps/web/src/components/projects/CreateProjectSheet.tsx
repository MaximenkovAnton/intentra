import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useCreateProject } from "../../api/queries"
import { useMeContext } from "../../api/readModels"
import type { Project } from "../../api/types"
import { Banner, Button, Input, Sheet } from "../../ui/primitives"

const PROJECT_KEY_PATTERN = /^[a-z][a-z0-9-]{1,31}$/
const PROJECT_NAME_MAX_LENGTH = 120

type FormErrors = {
  key?: string
  name?: string
}

export const CreateProjectSheet = ({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated?: (project: Project) => void
}) => {
  const { t } = useTranslation()
  const context = useMeContext()
  const createProject = useCreateProject()
  const apiErrorMessage = useApiErrorMessage()
  const [key, setKey] = useState("")
  const [name, setName] = useState("")
  const [repoUrl, setRepoUrl] = useState("")
  const [defaultBranch, setDefaultBranch] = useState("main")
  const [errors, setErrors] = useState<FormErrors>({})
  const keyId = useId()
  const nameId = useId()
  const repoUrlId = useId()
  const branchId = useId()

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {}
    const trimmedKey = key.trim()
    const trimmedName = name.trim()
    if (trimmedKey === "") nextErrors.key = t("projects.form.keyRequired")
    else if (!PROJECT_KEY_PATTERN.test(trimmedKey)) nextErrors.key = t("projects.form.keyInvalid")
    if (trimmedName === "") nextErrors.name = t("projects.form.nameRequired")
    else if (trimmedName.length > PROJECT_NAME_MAX_LENGTH) {
      nextErrors.name = t("projects.form.nameTooLong")
    }
    return nextErrors
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const nextErrors = validate()
    setErrors(nextErrors)
    if (nextErrors.key !== undefined || nextErrors.name !== undefined) return
    const trimmedRepoUrl = repoUrl.trim()
    const trimmedBranch = defaultBranch.trim()
    const workspaceKey = context.data?.activeWorkspace?.key
    createProject.mutate(
      {
        key: key.trim(),
        name: name.trim(),
        repoUrl: trimmedRepoUrl === "" ? null : trimmedRepoUrl,
        defaultBranch: trimmedBranch === "" ? "main" : trimmedBranch,
        ...(workspaceKey === undefined ? {} : { workspaceKey }),
      },
      {
        onSuccess: (created) => {
          onClose()
          onCreated?.(created)
        },
      },
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={t("projects.createTitle")}
      closeLabel={t("common.close")}
    >
      <form className="p-screen__rows" onSubmit={handleSubmit} noValidate>
        <Input
          id={nameId}
          label={t("projects.name")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
          autoFocus
        />
        <Input
          id={keyId}
          label={t("projects.key")}
          hint={t("projects.keyHint")}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          error={errors.key}
          autoComplete="off"
          spellCheck={false}
        />
        <Input
          id={repoUrlId}
          label={t("projects.repoUrl")}
          value={repoUrl}
          onChange={(event) => setRepoUrl(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <Input
          id={branchId}
          label={t("projects.defaultBranch")}
          value={defaultBranch}
          onChange={(event) => setDefaultBranch(event.target.value)}
        />
        <p className="p-screen__meta">{t("projects.createRunnerHint")}</p>
        {createProject.isError ? (
          <Banner severity="actionError">{apiErrorMessage(createProject.error)}</Banner>
        ) : null}
        <div className="p-screen__actions">
          <Button type="submit" loading={createProject.isPending}>
            {t("projects.createSubmit")}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
