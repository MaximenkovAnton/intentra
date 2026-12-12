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
}: ProjectChipProps) => (
  <button
    type="button"
    className={["p-project-chip", selected === true ? "p-project-chip--selected" : undefined]
      .filter(Boolean)
      .join(" ")}
    aria-pressed={onSelect === undefined ? undefined : selected === true}
    disabled={disabled}
    onClick={onSelect}
  >
    {projectKey}
    {count === undefined ? null : <span className="p-project-chip__count">{count}</span>}
  </button>
)
