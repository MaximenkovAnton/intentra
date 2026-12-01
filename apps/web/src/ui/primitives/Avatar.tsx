export type AvatarProps = {
  name: string
  src?: string | null
  size?: "sm" | "md" | "lg"
  decorative?: boolean
}

export const initialsOf = (name: string): string => {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0)
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase()
}

const SAME_ORIGIN = "https://intentra.invalid"

const hasUnsafeChar = (src: string): boolean =>
  src.includes("\\") ||
  Array.from(src).some((char) => {
    const code = char.codePointAt(0) ?? 0
    return code < 0x20 || code === 0x7f
  })

const isCspSafeSrc = (src: string): boolean => {
  if (/^data:image\//.test(src)) return true
  if (!src.startsWith("/") || hasUnsafeChar(src)) return false
  try {
    return new URL(src, SAME_ORIGIN).origin === SAME_ORIGIN
  } catch {
    return false
  }
}

export const Avatar = ({ name, src, size = "md", decorative = false }: AvatarProps) => {
  const classes = ["p-avatar", size === "md" ? undefined : `p-avatar--${size}`]
    .filter(Boolean)
    .join(" ")
  const hidden = decorative || undefined
  if (src !== undefined && src !== null && src !== "" && isCspSafeSrc(src)) {
    return (
      <span className={classes} aria-hidden={hidden}>
        <img src={src} alt={name} />
      </span>
    )
  }
  return (
    <span
      className={classes}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={hidden}
    >
      {initialsOf(name)}
    </span>
  )
}
