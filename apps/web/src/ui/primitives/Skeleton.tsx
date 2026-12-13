import { useEffect, useState } from "react"

export type SkeletonProps = {
  lines?: number
  width?: string
  height?: string
  className?: string
}

const VISIBILITY_DELAY_MS = 120

export const Skeleton = ({ lines = 1, width, height, className }: SkeletonProps) => {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(true)
    }, VISIBILITY_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])

  if (!visible) return null

  return (
    <div className={["p-skeleton-group", className].filter(Boolean).join(" ")} aria-busy="true">
      {Array.from({ length: Math.max(1, lines) }, (_, index) => (
        <div key={index} className="p-skeleton" aria-hidden="true" style={{ width, height }} />
      ))}
    </div>
  )
}
