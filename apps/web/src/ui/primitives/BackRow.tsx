import type { ReactNode } from "react"
import { ChevronLeftIcon } from "../icons/icons"

export type BackRowProps = {
  backLabel: string
  onBack: () => void
  title?: ReactNode
  actions?: ReactNode
}

export const BackRow = ({ backLabel, onBack, title, actions }: BackRowProps) => (
  <div className="p-back-row">
    <button type="button" className="p-back-row__back" aria-label={backLabel} onClick={onBack}>
      <ChevronLeftIcon />
    </button>
    <div className="p-back-row__title">{title}</div>
    {actions === undefined ? null : <div className="p-back-row__action">{actions}</div>}
  </div>
)
