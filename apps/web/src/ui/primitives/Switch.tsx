import * as SwitchPrimitive from "@radix-ui/react-switch"
import { useId } from "react"
import type { ReactNode } from "react"

export type SwitchProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  detail?: ReactNode
  variant?: "inline" | "card"
}

export const Switch = ({
  checked,
  onChange,
  label,
  disabled,
  detail,
  variant = "inline",
}: SwitchProps) => {
  const id = useId()
  const labelId = `${id}-label`
  const detailId = detail === undefined ? undefined : `${id}-detail`
  const card = variant === "card"
  return (
    <div className={card ? "p-control p-control--card" : "p-switch"}>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={detailId}
        className={card ? "p-switch__control p-control__control" : "p-switch__control"}
      >
        <SwitchPrimitive.Thumb className="p-switch__thumb" />
      </SwitchPrimitive.Root>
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
