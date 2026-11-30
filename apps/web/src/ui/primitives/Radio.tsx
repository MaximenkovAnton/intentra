import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { useId } from "react"
import type { ReactNode } from "react"

export type RadioGroupProps = {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string; detail?: ReactNode }[]
  variant?: "inline" | "card"
}

export const RadioGroup = ({
  label,
  value,
  onChange,
  options,
  variant = "inline",
}: RadioGroupProps) => {
  const id = useId()
  const labelId = `${id}-label`
  const card = variant === "card"
  return (
    <div className="p-field">
      <span className="p-field__label" id={labelId}>
        {label}
      </span>
      <RadioGroupPrimitive.Root
        value={value}
        onValueChange={onChange}
        aria-labelledby={labelId}
        className="p-radio-group"
      >
        {options.map((option) => {
          const optionId = `${id}-${option.value}`
          return (
            <div className={card ? "p-control p-control--card" : "p-radio"} key={option.value}>
              <RadioGroupPrimitive.Item
                id={optionId}
                value={option.value}
                className={card ? "p-radio__control p-control__control" : "p-radio__control"}
              />
              <label htmlFor={optionId} className={card ? "p-control__label" : undefined}>
                {option.label}
              </label>
              {option.detail === undefined ? null : (
                <span className="p-radio__detail">{option.detail}</span>
              )}
            </div>
          )
        })}
      </RadioGroupPrimitive.Root>
    </div>
  )
}
