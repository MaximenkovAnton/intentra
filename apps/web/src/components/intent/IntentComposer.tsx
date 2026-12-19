import { useState } from "react"
import type { FormEvent, KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { useSendIntentMessage } from "../../api/queries"
import { Button } from "../../ui/primitives/Button"
import { Textarea } from "../../ui/primitives/Field"

const MAX_BODY = 20_000

export type IntentComposerProps = {
  intentId: string
  canWrite: boolean
}

export const IntentComposer = ({ intentId, canWrite }: IntentComposerProps) => {
  const { t } = useTranslation()
  const send = useSendIntentMessage(intentId)
  const [draft, setDraft] = useState("")
  const [validation, setValidation] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  const sendDraft = () => {
    const trimmed = draft.trim()
    if (trimmed === "") {
      setValidation(t("intent.office.messageRequired"))
      return
    }
    setValidation(null)
    setFailed(false)
    send.mutate(
      { body: trimmed },
      {
        onSuccess: () => {
          setDraft("")
        },
        onError: () => {
          setFailed(true)
        },
      },
    )
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (send.isPending) return
    sendDraft()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return
    if (event.nativeEvent.isComposing) return
    if (event.shiftKey && !event.metaKey && !event.ctrlKey) return
    event.preventDefault()
    if (!send.isPending) sendDraft()
  }

  if (!canWrite) {
    return <p className="hint">{t("intentScreen.viewer")}</p>
  }

  return (
    <form className="p-intent-composer" onSubmit={submit} noValidate>
      <Textarea
        label={t("intent.office.messageLabel")}
        value={draft}
        maxLength={MAX_BODY}
        placeholder={t("intent.office.messagePlaceholder")}
        onChange={(event) => {
          setDraft(event.target.value)
          if (failed) setFailed(false)
        }}
        onKeyDown={onKeyDown}
      />
      {validation === null ? null : (
        <p className="field__error" role="alert">
          {validation}
        </p>
      )}
      {failed ? (
        <span className="p-intent-message__error" role="alert">
          {t("intent.office.sendFailed")}
          <Button variant="ghost" size="sm" onClick={sendDraft}>
            {t("intent.office.retry")}
          </Button>
        </span>
      ) : null}
      <div className="p-intent-composer__footer">
        <span className="p-intent-composer__counter">
          {t("intent.office.counter", { value: draft.length })}
        </span>
        <Button type="submit" variant="primary" size="sm" loading={send.isPending}>
          {t("intent.office.send")}
        </Button>
      </div>
    </form>
  )
}
