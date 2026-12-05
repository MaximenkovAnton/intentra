import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../api/errorMessages"
import { useCreateIntent } from "../api/queries"
import { Button, Dialog, Input, Textarea } from "../ui/primitives"

const TITLE_MAX_LENGTH = 200

type IntentCreateDialogProps = {
  projectKey: string
  onClose: () => void
}

export const IntentCreateDialog = ({ projectKey, onClose }: IntentCreateDialogProps) => {
  const { t } = useTranslation()
  const createIntent = useCreateIntent(projectKey)
  const apiErrorMessage = useApiErrorMessage()
  const [title, setTitle] = useState("")
  const [statement, setStatement] = useState("")
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedTitle = title.trim()
    const trimmedStatement = statement.trim()
    if (trimmedTitle === "") {
      setError(t("intents.form.titleRequired"))
      return
    }
    if (trimmedTitle.length > TITLE_MAX_LENGTH) {
      setError(t("intents.form.titleTooLong"))
      return
    }
    if (trimmedStatement === "") {
      setError(t("intents.form.statementRequired"))
      return
    }
    setError(null)
    createIntent.mutate(
      { title: trimmedTitle, statement: trimmedStatement, priority: "normal" },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t("intents.createTitle")}
      closeLabel={t("common.close")}
    >
      <form className="form" onSubmit={handleSubmit} noValidate>
        <Input
          label={t("intents.form.title")}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoComplete="off"
        />
        <Textarea
          label={t("intents.form.statement")}
          value={statement}
          onChange={(event) => setStatement(event.target.value)}
          rows={4}
        />
        {error === null ? null : (
          <p className="p-field__error" role="alert">
            {error}
          </p>
        )}
        {createIntent.isError ? (
          <p className="p-field__error" role="alert">
            {apiErrorMessage(createIntent.error)}
          </p>
        ) : null}
        <div className="p-screen__actions">
          <Button type="submit" loading={createIntent.isPending}>
            {t("intents.createSubmit")}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
