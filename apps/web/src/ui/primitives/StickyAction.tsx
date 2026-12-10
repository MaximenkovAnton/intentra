import type { ReactNode } from "react"
import { Button } from "./Button"

export type StickyActionProps = {
  label: string
  onClick: () => void
  icon?: ReactNode
  disabled?: boolean
}

export const StickyAction = ({ label, onClick, icon, disabled }: StickyActionProps) => (
  <div className="p-sticky-action">
    <Button variant="primary" icon={icon} disabled={disabled} onClick={onClick}>
      {label}
    </Button>
  </div>
)
