import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"
import { cloneElement, useRef, useState } from "react"
import type { KeyboardEvent, MouseEvent, ReactElement } from "react"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { CheckIcon } from "../icons/icons"
import { PriorityIcon } from "./PriorityIcon"
import type { PriorityLevel } from "./PriorityIcon"
import { Sheet } from "./Sheet"

export type PriorityOption = {
  level: PriorityLevel
  label: string
  consequence: string
}

export type PriorityMenuProps = {
  value: PriorityLevel
  options: readonly PriorityOption[]
  onChange: (level: PriorityLevel) => void
  trigger: ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
  sheetTitle: string
  sheetCloseLabel: string
}

type TriggerProps = {
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void
  "aria-haspopup"?: "menu" | "dialog"
  "aria-expanded"?: boolean
}

const PHONE_QUERY = "(max-width: 767px)"

export const PriorityMenu = ({
  value,
  options,
  onChange,
  trigger,
  open,
  onOpenChange,
  sheetTitle,
  sheetCloseLabel,
}: PriorityMenuProps) => {
  const phone = useMediaQuery(PHONE_QUERY)
  const [internalOpen, setInternalOpen] = useState(false)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const checkedRef = useRef<HTMLButtonElement | null>(null)
  const sheetOpen = open ?? internalOpen
  const triggerElement = trigger as ReactElement<TriggerProps>

  const setSheetOpen = (next: boolean) => {
    if (open === undefined) setInternalOpen(next)
    onOpenChange?.(next)
  }

  if (phone) {
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const current = itemRefs.current.findIndex(
        (element) => element !== null && element === document.activeElement,
      )
      if (current === -1) return
      let next: number | null = null
      switch (event.key) {
        case "ArrowDown":
          next = (current + 1) % options.length
          break
        case "ArrowUp":
          next = (current - 1 + options.length) % options.length
          break
        case "Home":
          next = 0
          break
        case "End":
          next = options.length - 1
          break
        default:
          return
      }
      event.preventDefault()
      if (next === null) return
      itemRefs.current[next]?.focus()
    }

    return (
      <>
        {cloneElement(triggerElement, {
          onClick: (event: MouseEvent<HTMLButtonElement>) => {
            triggerElement.props.onClick?.(event)
            setSheetOpen(true)
          },
          "aria-haspopup": "dialog",
          "aria-expanded": sheetOpen,
        })}
        <Sheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={sheetTitle}
          closeLabel={sheetCloseLabel}
          initialFocusRef={checkedRef}
        >
          <div
            className="p-priority-menu__options"
            role="menu"
            aria-label={sheetTitle}
            onKeyDown={handleKeyDown}
          >
            {options.map((option, index) => (
              <button
                key={option.level}
                ref={(element) => {
                  itemRefs.current[index] = element
                  if (element !== null && option.level === value) checkedRef.current = element
                }}
                type="button"
                role="menuitemradio"
                aria-checked={option.level === value}
                className="p-priority-menu__item"
                onClick={() => {
                  onChange(option.level)
                  setSheetOpen(false)
                }}
              >
                <PriorityIcon level={option.level} />
                <span className="p-priority-menu__text">
                  <span className="p-priority-menu__label">{option.label}</span>
                  <span className="p-priority-menu__consequence">{option.consequence}</span>
                </span>
                <span className="p-priority-menu__check">
                  {option.level === value ? <CheckIcon /> : null}
                </span>
              </button>
            ))}
          </div>
        </Sheet>
      </>
    )
  }

  return (
    <DropdownMenuPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DropdownMenuPrimitive.Trigger asChild>{triggerElement}</DropdownMenuPrimitive.Trigger>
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
}
