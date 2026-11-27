import * as SwitchPrimitive from "@radix-ui/react-switch"
import { useId } from "react"

export type SwitchProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}

export const Switch = ({ checked, onChange, label, disabled }: SwitchProps) => {
  const id = useId()
  const labelId = `${id}-label`
  return (
    <div className="p-switch">
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-labelledby={labelId}
        className="p-switch__control"
      >
        <SwitchPrimitive.Thumb className="p-switch__thumb" />
      </SwitchPrimitive.Root>
      <label id={labelId} htmlFor={id}>
        {label}
      </label>
    </div>
  )
}
