import { useParams, useSearch } from "@tanstack/react-router"

export const useActiveProjectKey = (): string | undefined => {
  const params = useParams({ strict: false }) as { key?: string }
  const search = useSearch({ strict: false }) as { project?: string }
  return params.key ?? search.project
}
