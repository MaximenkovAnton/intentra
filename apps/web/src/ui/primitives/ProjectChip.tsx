export type ProjectChipProps = {
  projectKey: string
  count?: number
  selected?: boolean
  disabled?: boolean
  onSelect?: () => void
}

export const ProjectChip = ({
  projectKey,
  count,
  selected,
  disabled,
  onSelect,
}: ProjectChipProps) => {
  const className = [
    "p-project-chip",
    selected === true ? "p-project-chip--selected" : undefined,
    onSelect === undefined ? "p-project-chip--static" : undefined,
  ]
    .filter(Boolean)
    .join(" ")
  const content = (
    <>
      {projectKey}
      {count === undefined ? null : <span className="p-project-chip__count">{count}</span>}
    </>
  )

  if (onSelect === undefined) {
    return <span className={className}>{content}</span>
  }

  return (
    <button
      type="button"
      className={className}
      aria-pressed={selected === true}
      disabled={disabled}
      onClick={onSelect}
    >
      {content}
    </button>
  )
}
