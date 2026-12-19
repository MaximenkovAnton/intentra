export type CountBadgeProps = {
  count: number
  className?: string
}

export const CountBadge = ({ count, className }: CountBadgeProps) => {
  if (count <= 0) return null
  const text = count > 99 ? "99+" : String(count)
  return (
    <span className={["p-count-badge", className].filter(Boolean).join(" ")}>{text}</span>
  )
}
