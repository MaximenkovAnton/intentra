const pad = (value: number): string => String(value).padStart(2, "0")

export const formatElapsedClock = (milliseconds: number): string => {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours === 0) return `${pad(minutes)}:${pad(seconds)}`
  return `${String(hours)}:${pad(minutes)}:${pad(seconds)}`
}

export const formatRelativeTime = (
  value: string | Date,
  now: Date,
  locale: string,
): string => {
  const date = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : ""
  const elapsed = Math.max(0, now.getTime() - date.getTime())
  if (elapsed < 1000) {
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" }).format(
      0,
      "second",
    )
  }
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "always", style: "short" })
  const seconds = Math.round(elapsed / 1000)
  if (seconds < 60) return formatter.format(-seconds, "second")
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return formatter.format(-minutes, "minute")
  const hours = Math.round(minutes / 60)
  if (hours < 24) return formatter.format(-hours, "hour")
  return formatter.format(-Math.round(hours / 24), "day")
}
