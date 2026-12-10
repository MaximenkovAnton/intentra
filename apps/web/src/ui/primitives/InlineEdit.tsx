import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"

export type InlineEditProps = {
  value: string
  label: string
  onSave: (value: string) => void | Promise<void>
  saveLabel: string
  cancelLabel: string
  error?: string
}

export const InlineEdit = ({
  value,
  label,
  onSave,
  saveLabel,
  cancelLabel,
  error,
}: InlineEditProps) => {
  const generatedId = useId()
  const errorId = `${generatedId}-error`
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const valueRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wasEditingRef = useRef(false)

  useEffect(() => {
    if (editing && !saving) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    if (wasEditingRef.current && !editing) valueRef.current?.focus()
    wasEditingRef.current = editing
  }, [editing, saving])

  const start = () => {
    setDraft(value)
    setFailed(false)
    setEditing(true)
  }

  const cancel = () => {
    setDraft(value)
    setEditing(false)
    setSaving(false)
    setFailed(false)
  }

  const commit = async () => {
    if (saving) return
    const next = draft
    if (next === value) {
      setEditing(false)
      return
    }
    setSaving(true)
    setFailed(false)
    try {
      await onSave(next)
      setSaving(false)
      setEditing(false)
    } catch {
      setDraft(value)
      setSaving(false)
      setEditing(false)
      setFailed(true)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault()
      void commit()
      return
    }
    if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  }

  if (!editing) {
    return (
      <div className="p-inline-edit">
        <button
          ref={valueRef}
          type="button"
          className="p-inline-edit__value"
          aria-label={label}
          onClick={start}
        >
          {value}
        </button>
        {failed && error !== undefined ? (
          <p className="p-field__error" id={errorId} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div className="p-inline-edit">
      <input
        ref={inputRef}
        type="text"
        className="p-inline-edit__input"
        aria-label={label}
        aria-invalid={failed || undefined}
        value={draft}
        disabled={saving}
        onChange={(event) => {
          setDraft(event.target.value)
        }}
        onKeyDown={handleKeyDown}
      />
      <div className="p-inline-edit__actions">
        <button
          type="button"
          className="p-button p-button--primary p-button--sm"
          disabled={saving}
          onClick={() => {
            void commit()
          }}
        >
          {saveLabel}
        </button>
        <button
          type="button"
          className="p-button p-button--ghost p-button--sm"
          disabled={saving}
          onClick={cancel}
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  )
}
