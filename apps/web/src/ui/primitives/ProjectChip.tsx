export type ProjectChipProps = {
  projectKey: string
  count?: number
  selected?: boolean
  onSelect?: () => void
}

export const ProjectChip = ({ projectKey, count, selected, onSelect }: ProjectChipProps) => (
  <button
    type="button"
    className={["p-project-chip", selected === true ? "p-project-chip--selected" : undefined]
      .filter(Boolean)
      .join(" ")}
    aria-pressed={onSelect === undefined ? undefined : selected === true}
    onClick={onSelect}
  >
    {projectKey}
    {count === undefined ? null : <span className="p-project-chip__count">{count}</span>}
  </button>
)
