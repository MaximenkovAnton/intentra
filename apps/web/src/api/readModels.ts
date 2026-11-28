import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api, unwrapResponse } from "./client"
import { queryKeys } from "./queries"
import type {
  IntentMessagePage,
  IntentOverview,
  IntentStatus,
  MeContext,
  RenameRunnerInput,
  RunnerDetail,
  RunnerList,
  RunnerSummaryList,
  SpecVersionList,
  StageKindValue,
  UpdateMeInput,
} from "./types"

export type IntentFilters = {
  project?: string
  status?: IntentStatus
  stage?: StageKindValue
  cursor?: string
  limit?: number
}

export const readModelKeys = {
  meContext: ["me", "context"] as const,
  today: (project: string | null) => ["today", project] as const,
  intents: (filters: IntentFilters) => ["intents", "search", filters] as const,
  search: (query: string) => ["search", query] as const,
  runners: ["runners"] as const,
  projectRunners: (key: string) => ["projects", "runners", key] as const,
  runnerDetail: (id: string) => ["runners", "detail", id] as const,
  intentOverview: (id: string) => ["intents", "overview", id] as const,
  intentMessages: (id: string) => ["intents", "messages", id] as const,
  specVersions: (id: string) => ["intents", "versions", id] as const,
}

export const meContextQueryOptions = queryOptions<MeContext>({
  queryKey: readModelKeys.meContext,
  queryFn: () => unwrapResponse(api.GET("/api/me/context")),
  staleTime: 30_000,
})

export const useMeContext = () => useQuery(meContextQueryOptions)

export const useToday = (project: string | null) =>
  useQuery({
    queryKey: readModelKeys.today(project),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/today", {
          params: { query: project === null ? {} : { project } },
        }),
      ),
  })

export const useIntentList = (filters: IntentFilters) =>
  useQuery({
    queryKey: readModelKeys.intents(filters),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents", {
          params: { query: filters },
        }),
      ),
  })

export const useIntentOverview = (intentId: string) =>
  useQuery<IntentOverview>({
    queryKey: readModelKeys.intentOverview(intentId),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents/{id}/overview", { params: { path: { id: intentId } } }),
      ),
    enabled: intentId.length > 0,
  })

export const useIntentMessagePage = (intentId: string) =>
  useQuery<IntentMessagePage>({
    queryKey: readModelKeys.intentMessages(intentId),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents/{id}/messages", { params: { path: { id: intentId } } }),
      ),
    enabled: intentId.length > 0,
  })

export const useSpecVersions = (intentId: string) =>
  useQuery<SpecVersionList>({
    queryKey: readModelKeys.specVersions(intentId),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents/{id}/spec/versions", { params: { path: { id: intentId } } }),
      ),
    enabled: intentId.length > 0,
  })

export const useSearch = (query: string) => {
  const trimmed = query.trim()
  return useQuery({
    queryKey: readModelKeys.search(trimmed),
    queryFn: () =>
      unwrapResponse(api.GET("/api/search", { params: { query: { q: trimmed, limit: 50 } } })),
    enabled: trimmed.length >= 2,
  })
}

export const useRunnerList = () =>
  useQuery<RunnerList>({
    queryKey: readModelKeys.runners,
    queryFn: () => unwrapResponse(api.GET("/api/runners")),
  })

export const useRunnerDetail = (runnerId: string | null) =>
  useQuery<RunnerDetail>({
    queryKey: readModelKeys.runnerDetail(runnerId ?? ""),
    queryFn: () =>
      unwrapResponse(api.GET("/api/runners/{id}", { params: { path: { id: runnerId ?? "" } } })),
    enabled: runnerId !== null,
  })

export const useProjectRunners = (projectKey: string) =>
  useQuery<RunnerSummaryList>({
    queryKey: readModelKeys.projectRunners(projectKey),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/projects/{key}/runners", { params: { path: { key: projectKey } } }),
      ),
    enabled: projectKey.length > 0,
  })

export const useUpdateMe = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateMeInput) =>
      unwrapResponse(api.PATCH("/api/auth/me", { body: input })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me })
      void queryClient.invalidateQueries({ queryKey: ["today"] })
      void queryClient.invalidateQueries({ queryKey: ["intents"] })
    },
  })
}

export const useRenameRunner = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ runnerId, input }: { runnerId: string; input: RenameRunnerInput }) =>
      unwrapResponse(
        api.PATCH("/api/runners/{id}", { params: { path: { id: runnerId } }, body: input }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: readModelKeys.runners })
      void queryClient.invalidateQueries({ queryKey: ["projects", "runners"] })
    },
  })
}
