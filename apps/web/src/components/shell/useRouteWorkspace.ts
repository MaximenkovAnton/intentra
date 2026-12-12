import { useSearch } from "@tanstack/react-router"
import type { MeContext } from "@intentra/contracts"
import { useMeContext } from "../../api/readModels"

export type RouteWorkspace = MeContext["workspaces"][number]

export type RouteWorkspaceState = {
  workspace: RouteWorkspace | null
  workspaces: MeContext["workspaces"]
  context: MeContext | undefined
}

const nonEmpty = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined

export const useRouteWorkspace = (): RouteWorkspaceState => {
  const search = useSearch({ strict: false }) as { workspace?: unknown }
  const context = useMeContext()
  const workspaces = context.data?.workspaces ?? []
  const requested = nonEmpty(search.workspace)
  const requestedWorkspace =
    requested === undefined ? undefined : workspaces.find((entry) => entry.key === requested)
  const fallback = context.data?.activeWorkspace ?? workspaces[0]
  return {
    workspace: requestedWorkspace ?? fallback ?? null,
    workspaces,
    context: context.data,
  }
}
