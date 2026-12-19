import { useWork } from "../../api/readModels"
import { useRouteWorkspace } from "./useRouteWorkspace"

export type NavCounts = {
  work: number
  runners: number
  onlineRunners: number
  totalRunners: number
}

export const EMPTY_NAV_COUNTS: NavCounts = {
  work: 0,
  runners: 0,
  onlineRunners: 0,
  totalRunners: 0,
}

export const useNavCounts = (): NavCounts => {
  const { workspace } = useRouteWorkspace()
  const work = useWork(workspace?.key ?? null, undefined, "all")
  const runners = work.data?.queue.runners ?? []
  return {
    work: work.data?.attention.length ?? 0,
    runners: runners.filter((runner) => !runner.online).length,
    onlineRunners: runners.filter((runner) => runner.online).length,
    totalRunners: runners.length,
  }
}
