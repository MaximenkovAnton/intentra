import { ProjectChip } from "./ProjectChip"

export const PROJECT_FILTER_ALL = "all"

export type ProjectFilterProps = {
  label: string
  allLabel: string
  options: readonly string[]
  value: string
  onChange: (value: string) => void
}

export const ProjectFilter = ({
  label,
  allLabel,
  options,
  value,
  onChange,
}: ProjectFilterProps) => (
  <div className="p-project-filter" role="group" aria-label={label}>
    <ProjectChip
      projectKey={allLabel}
      selected={value === PROJECT_FILTER_ALL}
      onSelect={() => {
        onChange(PROJECT_FILTER_ALL)
      }}
    />
    {options.map((projectKey) => (
      <ProjectChip
        key={projectKey}
        projectKey={projectKey}
        selected={value === projectKey}
        onSelect={() => {
          onChange(projectKey)
        }}
      />
    ))}
  </div>
)
