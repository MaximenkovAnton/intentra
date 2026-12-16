import { useWork } from "../../api/readModels"
import { useRouteWorkspace } from "./useRouteWorkspace"

export type NavCounts = {
  work: number
  runners: number
}

export const useNavCounts = (): NavCounts => {
  const { workspace } = useRouteWorkspace()
  const work = useWork(workspace?.key ?? null, undefined, "all")
  return {
    work: work.data?.attention.length ?? 0,
    runners: work.data?.queue.runners.filter((runner) => !runner.online).length ?? 0,
  }
}
