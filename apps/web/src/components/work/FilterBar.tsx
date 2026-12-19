import { useTranslation } from "react-i18next"
import type { ProjectRef, WorkSegment, WorkSegments } from "@intentra/contracts"
import { Input } from "../../ui/primitives/Field"
import { PROJECT_FILTER_ALL, ProjectFilter } from "../../ui/primitives/ProjectFilter"
import { Segmented } from "../../ui/primitives/Segmented"
import { WORK_SEGMENTS } from "../../pages/workHome"

type FilterBarProps = {
  segments: WorkSegments
  segment: WorkSegment
  project: string | undefined
  projects: readonly ProjectRef[]
  query: string
  onQueryChange: (query: string) => void
  onSegmentChange: (segment: WorkSegment) => void
  onProjectChange: (project: string | undefined) => void
}

const SEGMENT_LABEL_KEYS: Record<WorkSegment, string> = {
  all: "work.filters.all",
  mine: "work.filters.mine",
  active: "work.filters.active",
  queued: "work.filters.queued",
  done: "work.filters.done",
}

export const FilterBar = ({
  segments,
  segment,
  project,
  projects,
  query,
  onQueryChange,
  onSegmentChange,
  onProjectChange,
}: FilterBarProps) => {
  const { t } = useTranslation()

  return (
    <div className="p-work-filters">
      <Segmented
        label={t("work.filters.segmentsLabel")}
        value={segment}
        options={WORK_SEGMENTS.map((segment) => ({
          value: segment,
          label: t(SEGMENT_LABEL_KEYS[segment]),
          count: segments[segment],
        }))}
        onChange={(value) => {
          onSegmentChange(WORK_SEGMENTS.find((segment) => segment === value) ?? "all")
        }}
      />
      <ProjectFilter
        label={t("work.filter.label")}
        allLabel={t("work.filter.all")}
        options={projects.map((entry) => entry.key)}
        value={project ?? PROJECT_FILTER_ALL}
        onChange={(value) => {
          onProjectChange(value === PROJECT_FILTER_ALL ? undefined : value)
        }}
      />
      <Input
        type="search"
        label={t("work.filters.searchLabel")}
        placeholder={t("work.filters.searchPlaceholder")}
        value={query}
        data-surface-search=""
        onChange={(event) => {
          onQueryChange(event.target.value)
        }}
      />
    </div>
  )
}
