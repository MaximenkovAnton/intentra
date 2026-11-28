import * as CheckboxPrimitive from "@radix-ui/react-checkbox"
import { useId } from "react"

export type CheckboxProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}

export const Checkbox = ({ checked, onChange, label, disabled }: CheckboxProps) => {
  const id = useId()
  const labelId = `${id}-label`
  return (
    <div className="p-checkbox">
      <CheckboxPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={(value) => {
          onChange(value === true)
        }}
        disabled={disabled}
        aria-labelledby={labelId}
        className="p-checkbox__control"
      >
        <CheckboxPrimitive.Indicator>
          <svg
            viewBox="0 0 24 24"
            width={16}
            height={16}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M5 12l5 5L19 7" />
          </svg>
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <label id={labelId} htmlFor={id}>
        {label}
      </label>
    </div>
  )
}
