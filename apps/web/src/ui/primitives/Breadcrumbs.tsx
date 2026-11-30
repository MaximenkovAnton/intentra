import { ChevronRightIcon } from "../icons/icons"

export type BreadcrumbItem = {
  label: string
  href?: string
}

export type BreadcrumbsProps = {
  items: readonly BreadcrumbItem[]
  label: string
  className?: string
}

export const Breadcrumbs = ({ items, label, className }: BreadcrumbsProps) => (
  <nav className={["p-breadcrumbs", className].filter(Boolean).join(" ")} aria-label={label}>
    <ol className="p-breadcrumbs__list">
      {items.map((item, index) => {
        const current = index === items.length - 1
        return (
          <li className="p-breadcrumbs__item" key={`${item.label}-${String(index)}`}>
            {current || item.href === undefined ? (
              <span aria-current={current ? "page" : undefined}>{item.label}</span>
            ) : (
              <a href={item.href}>{item.label}</a>
            )}
            {current ? null : <ChevronRightIcon className="p-breadcrumbs__separator" />}
          </li>
        )
      })}
    </ol>
  </nav>
)
