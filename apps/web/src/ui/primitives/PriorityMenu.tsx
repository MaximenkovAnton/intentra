import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"
import type { ReactElement, ReactNode } from "react"
import { CheckIcon } from "../icons/icons"
import { PriorityIcon } from "./PriorityIcon"
import type { PriorityLevel } from "./PriorityIcon"

export type PriorityOption = {
  level: PriorityLevel
  label: string
  consequence: string
}

export type PriorityMenuProps = {
  value: PriorityLevel
  options: readonly PriorityOption[]
  onChange: (level: PriorityLevel) => void
  trigger: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export const PriorityMenu = ({
  value,
  options,
  onChange,
  trigger,
  open,
  onOpenChange,
}: PriorityMenuProps) => (
  <DropdownMenuPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DropdownMenuPrimitive.Trigger asChild>{trigger as ReactElement}</DropdownMenuPrimitive.Trigger>
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content className="p-priority-menu" sideOffset={4} align="start">
        <DropdownMenuPrimitive.RadioGroup value={value}>
          {options.map((option) => (
            <DropdownMenuPrimitive.RadioItem
              key={option.level}
              value={option.level}
              className="p-priority-menu__item"
              onSelect={() => {
                onChange(option.level)
              }}
            >
              <PriorityIcon level={option.level} />
              <span className="p-priority-menu__text">
                <span className="p-priority-menu__label">{option.label}</span>
                <span className="p-priority-menu__consequence">{option.consequence}</span>
              </span>
              <DropdownMenuPrimitive.ItemIndicator className="p-priority-menu__check">
                <CheckIcon />
              </DropdownMenuPrimitive.ItemIndicator>
            </DropdownMenuPrimitive.RadioItem>
          ))}
        </DropdownMenuPrimitive.RadioGroup>
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  </DropdownMenuPrimitive.Root>
)
