import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import { cloneElement, useId } from "react"
import type { ReactElement } from "react"

export type TooltipProps = {
  content: string
  children: ReactElement
  className?: string
}

type DescribedElement = ReactElement<{ "aria-describedby"?: string }>

const withDescription = (existing: string | undefined, id: string): string =>
  existing === undefined || existing === "" ? id : `${existing} ${id}`

export const Tooltip = ({ content, children, className }: TooltipProps) => {
  const descriptionId = useId()
  const describedChild = cloneElement(children as DescribedElement, {
    "aria-describedby": withDescription(
      (children.props as { "aria-describedby"?: string })["aria-describedby"],
      descriptionId,
    ),
  })
  return (
    <TooltipPrimitive.Provider delayDuration={0}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{describedChild}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            className={["p-tooltip", className].filter(Boolean).join(" ")}
            sideOffset={4}
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
      <span id={descriptionId} className="p-visually-hidden">
        {content}
      </span>
    </TooltipPrimitive.Provider>
  )
}
