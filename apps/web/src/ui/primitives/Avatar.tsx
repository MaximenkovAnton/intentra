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

export const Avatar = ({ name, src, size = "md", decorative = false }: AvatarProps) => {
  const classes = ["p-avatar", size === "md" ? undefined : `p-avatar--${size}`]
    .filter(Boolean)
    .join(" ")
  const hidden = decorative || undefined
  if (src !== undefined && src !== null && src !== "") {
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
