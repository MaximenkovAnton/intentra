import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { useId } from "react"
import type { ReactNode } from "react"

export type RadioGroupProps = {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string; detail?: ReactNode }[]
}

export const RadioGroup = ({ label, value, onChange, options }: RadioGroupProps) => {
  const id = useId()
  const labelId = `${id}-label`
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
            <div className="p-radio" key={option.value}>
              <RadioGroupPrimitive.Item
                id={optionId}
                value={option.value}
                className="p-radio__control"
              />
              <label htmlFor={optionId}>{option.label}</label>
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
