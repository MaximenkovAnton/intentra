import * as PopoverPrimitive from "@radix-ui/react-popover"
import { cloneElement, useState } from "react"
import type { ReactElement, ReactNode } from "react"
import { XIcon } from "../icons/icons"

export type PopoverProps = {
  trigger: ReactNode
  children: ReactNode
  label: string
  closeLabel: string
  triggerLabel?: string | null
  role?: "dialog" | "group"
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

type LabelledTrigger = ReactElement<{ "aria-label"?: string }>

export const Popover = ({
  trigger,
  children,
  label,
  closeLabel,
  triggerLabel,
  role = "dialog",
  className,
  open: controlledOpen,
  onOpenChange,
}: PopoverProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const open = controlledOpen ?? uncontrolledOpen
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next)
    onOpenChange?.(next)
  }
  const isDialog = role === "dialog"
  const labelledTrigger =
    triggerLabel === null
      ? (trigger as LabelledTrigger)
      : cloneElement(trigger as LabelledTrigger, { "aria-label": triggerLabel ?? label })
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen} modal={isDialog}>
      <PopoverPrimitive.Trigger asChild>{labelledTrigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          role={role}
          aria-label={label}
          className={["p-popover", className].filter(Boolean).join(" ")}
          sideOffset={4}
          align="start"
        >
          <button
            type="button"
            className="p-dialog__close"
            aria-label={closeLabel}
            onClick={() => {
              setOpen(false)
            }}
          >
            <XIcon />
          </button>
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
