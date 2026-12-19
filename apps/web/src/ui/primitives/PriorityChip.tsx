import { useRef, useState } from "react"
import { ChevronDownIcon } from "../icons/icons"
import { PriorityIcon } from "./PriorityIcon"
import type { PriorityLevel } from "./PriorityIcon"
import { PriorityMenu } from "./PriorityMenu"
import type { PriorityOption } from "./PriorityMenu"

export type PriorityChipProps = {
  level: PriorityLevel
  label: string
  menuLabel: string
  options: readonly PriorityOption[]
  onChange: (level: PriorityLevel) => void
  sheetTitle: string
  sheetCloseLabel: string
}

export const PriorityChip = ({
  level,
  label,
  menuLabel,
  options,
  onChange,
  sheetTitle,
  sheetCloseLabel,
}: PriorityChipProps) => {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  return (
    <PriorityMenu
      value={level}
      options={options}
      onChange={(next) => {
        onChange(next)
        setOpen(false)
        triggerRef.current?.focus()
      }}
      open={open}
      onOpenChange={setOpen}
      sheetTitle={sheetTitle}
      sheetCloseLabel={sheetCloseLabel}
      trigger={
        <button
          ref={triggerRef}
          type="button"
          className="p-priority-chip"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={menuLabel}
        >
          <PriorityIcon level={level} />
          <span className="p-priority-chip__label">{label}</span>
          <ChevronDownIcon className="p-priority-chip__chevron" />
        </button>
      }
    />
  )
}
