export type SkeletonProps = {
  lines?: number
  width?: string
  height?: string
  className?: string
}

export const Skeleton = ({ lines = 1, width, height, className }: SkeletonProps) => (
  <div className={["p-skeleton-group", className].filter(Boolean).join(" ")} aria-busy="true">
    {Array.from({ length: Math.max(1, lines) }, (_, index) => (
      <div key={index} className="p-skeleton" aria-hidden="true" style={{ width, height }} />
    ))}
  </div>
)
