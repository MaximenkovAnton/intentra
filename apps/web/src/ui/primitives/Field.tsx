import { useId } from "react"
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react"

type FieldProps = {
  label: string
  error?: string
  hint?: string
  id?: string
}

export type InputProps = FieldProps & InputHTMLAttributes<HTMLInputElement>
export type TextareaProps = FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>
export type SelectProps = FieldProps & SelectHTMLAttributes<HTMLSelectElement>

const withClassName = (base: string, className: string | undefined): string =>
  className === undefined || className === "" ? base : `${base} ${className}`

const describedBy = (
  explicit: string | undefined,
  errorId: string | undefined,
  hintId: string | undefined,
): string | undefined => {
  const ids = [explicit, errorId, hintId].filter(
    (value): value is string => value !== undefined && value !== "",
  )
  return ids.length === 0 ? undefined : ids.join(" ")
}

const useFieldIds = (id: string | undefined, error: string | undefined, hint: string | undefined) => {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  return {
    fieldId,
    errorId: error === undefined ? undefined : `${fieldId}-error`,
    hintId: hint === undefined ? undefined : `${fieldId}-hint`,
  }
}

type FieldFrameProps = {
  label: string
  fieldId: string
  error?: string
  errorId?: string
  hint?: string
  hintId?: string
  children: ReactNode
}

const FieldFrame = ({
  label,
  fieldId,
  error,
  errorId,
  hint,
  hintId,
  children,
}: FieldFrameProps) => (
  <div className="p-field">
    <label className="p-field__label" htmlFor={fieldId}>
      {label}
    </label>
    {children}
    {hint === undefined ? null : (
      <p className="p-field__hint" id={hintId}>
        {hint}
      </p>
    )}
    {error === undefined ? null : (
      <p className="p-field__error" id={errorId} role="alert">
        {error}
      </p>
    )}
  </div>
)

export const Input = ({ label, error, hint, id, className, ...rest }: InputProps) => {
  const { fieldId, errorId, hintId } = useFieldIds(id, error, hint)
  return (
    <FieldFrame label={label} fieldId={fieldId} error={error} errorId={errorId} hint={hint} hintId={hintId}>
      <input
        {...rest}
        id={fieldId}
        className={withClassName("p-input", className)}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy(rest["aria-describedby"], errorId, hintId)}
      />
    </FieldFrame>
  )
}

export const Textarea = ({ label, error, hint, id, className, ...rest }: TextareaProps) => {
  const { fieldId, errorId, hintId } = useFieldIds(id, error, hint)
  return (
    <FieldFrame label={label} fieldId={fieldId} error={error} errorId={errorId} hint={hint} hintId={hintId}>
      <textarea
        {...rest}
        id={fieldId}
        className={withClassName("p-textarea", className)}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy(rest["aria-describedby"], errorId, hintId)}
      />
    </FieldFrame>
  )
}

export const Select = ({ label, error, hint, id, className, children, ...rest }: SelectProps) => {
  const { fieldId, errorId, hintId } = useFieldIds(id, error, hint)
  return (
    <FieldFrame label={label} fieldId={fieldId} error={error} errorId={errorId} hint={hint} hintId={hintId}>
      <select
        {...rest}
        id={fieldId}
        className={withClassName("p-select", className)}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy(rest["aria-describedby"], errorId, hintId)}
      >
        {children}
      </select>
    </FieldFrame>
  )
}
