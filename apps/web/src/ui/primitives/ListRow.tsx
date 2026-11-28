import type { ReactNode } from "react"

export type ListRowMenu = {
  label: string
  expanded: boolean
  controls: string
  onClick: () => void
}

export type ListRowProps = {
  title: ReactNode
  href: string
  meta?: ReactNode
  menu?: ListRowMenu
  className?: string
}

export const ListRow = ({ title, href, meta, menu, className }: ListRowProps) => (
  <div className={["p-list-row", className].filter(Boolean).join(" ")}>
    <a className="p-list-row__title" href={href}>
      {title}
    </a>
    {meta ? <span className="p-list-row__meta">{meta}</span> : null}
    {menu ? (
      <button
        type="button"
        className="p-list-row__menu"
        aria-label={menu.label}
        aria-haspopup="menu"
        aria-expanded={menu.expanded}
        aria-controls={menu.controls}
        onClick={menu.onClick}
      />
    ) : null}
  </div>
)
