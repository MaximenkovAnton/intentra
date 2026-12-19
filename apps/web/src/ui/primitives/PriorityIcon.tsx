export type PriorityLevel = "urgent" | "high" | "normal" | "low"

export type PriorityIconProps = {
  level: PriorityLevel
  className?: string
}

export const PriorityIcon = ({ level, className }: PriorityIconProps) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    data-priority={level}
    className={["p-priority-icon", `p-priority-icon--${level}`, className].filter(Boolean).join(" ")}
  >
    {level === "urgent" ? (
      <>
        <path d="M4 7.5 8 3.5l4 4" />
        <path d="M4 12.5 8 8.5l4 4" />
      </>
    ) : null}
    {level === "high" ? <path d="M4 10 8 6l4 4" /> : null}
    {level === "normal" ? (
      <>
        <path d="M4 6h8" />
        <path d="M4 10h8" />
      </>
    ) : null}
    {level === "low" ? <path d="M4 6l4 4 4-4" /> : null}
  </svg>
)
