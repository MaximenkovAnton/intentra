import * as CheckboxPrimitive from "@radix-ui/react-checkbox"
import { useId } from "react"
import type { ReactNode } from "react"

export type CheckboxProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  detail?: ReactNode
  variant?: "inline" | "card"
}

export const Checkbox = ({
  checked,
  onChange,
  label,
  disabled,
  detail,
  variant = "inline",
}: CheckboxProps) => {
  const id = useId()
  const labelId = `${id}-label`
  const detailId = detail === undefined ? undefined : `${id}-detail`
  const card = variant === "card"
  return (
    <div className={card ? "p-control p-control--card" : "p-checkbox"}>
      <CheckboxPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={(value) => {
          onChange(value === true)
        }}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={detailId}
        className={card ? "p-checkbox__control p-control__control" : "p-checkbox__control"}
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
      <label id={labelId} htmlFor={id} className={card ? "p-control__label" : undefined}>
        {label}
      </label>
      {detailId === undefined ? null : (
        <span className="p-control__detail" id={detailId}>
          {detail}
        </span>
      )}
    </div>
  )
}
