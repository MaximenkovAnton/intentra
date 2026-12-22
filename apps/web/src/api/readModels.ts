import {
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type { QueryClient } from "@tanstack/react-query"
import type {
  BatchPauseInput,
  QueueView,
  RunnerGroupList,
  SetActiveWorkspaceInput,
  WorkSegment,
  WorkView,
} from "@intentra/contracts"
import { api, expectNoContent, unwrapResponse } from "./client"
import { queryKeys } from "./queries"
import type {
  AgentList,
  CreateAgentBody,
  CreateIntentInput,
  CreateSkillInput,
  IntentOverview,
  IntentStatus,
  MeContext,
  NotificationList,
  NotificationReadAck,
  NotificationReadAll,
  RenameRunnerInput,
  RunnerDetail,
  RunnerSummaryList,
  SkillList,
  SpecVersionList,
  StageKindValue,
  UpdateAgentInput,
  UpdateMeInput,
  UpdateSkillInput,
  WorkflowList,
} from "./types"
import type { ProjectAccess } from "../auth/permissions"

export type IntentFilters = {
  project?: string
  status?: IntentStatus
  stage?: StageKindValue
  cursor?: string
  limit?: number
}

export const readModelKeys = {
  meContext: ["me", "context"] as const,
  workflows: ["workflows"] as const,
  work: (workspaceKey: string | null, project: string | undefined, segment: WorkSegment) =>
    ["work", workspaceKey, project ?? "all", segment] as const,
  intents: (filters: IntentFilters) => ["intents", "search", filters] as const,
  search: (query: string, workspaceKey: string | null) =>
    ["search", query, workspaceKey ?? "all"] as const,
  runners: ["runners"] as const,
  projectRunners: (key: string) => ["projects", "runners", key] as const,
  runnerDetail: (id: string) => ["runners", "detail", id] as const,
  intentOverview: (id: string) => ["intents", "overview", id] as const,
  intentMessages: (id: string) => ["intents", "messages", id] as const,
  specVersions: (id: string) => ["intents", "versions", id] as const,
  runnerGroups: (id: string) => ["intents", "runner-groups", id] as const,
  queue: (workspaceKey: string) => ["workspaces", "queue", workspaceKey] as const,
  adminAgents: ["admin", "agents"] as const,
  adminSkills: ["admin", "skills"] as const,
}

export const meContextQueryOptions = queryOptions<MeContext>({
  queryKey: readModelKeys.meContext,
  queryFn: () => unwrapResponse(api.GET("/api/me/context")),
  staleTime: 30_000,
})

export const useMeContext = () => useQuery(meContextQueryOptions)

export const useMyProjectRole = (projectKey: string | undefined): ProjectAccess | null => {
  const context = useMeContext()
  if (projectKey === undefined || context.data === undefined) return null
  return context.data.projects.find((project) => project.key === projectKey)?.role ?? null
}

export const useSetActiveWorkspace = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SetActiveWorkspaceInput) =>
      unwrapResponse(api.PATCH("/api/me/context", { body: input })),
    onSuccess: (context) => {
      queryClient.setQueryData<MeContext>(readModelKeys.meContext, context)
    },
  })
}

export const workflowsQueryOptions = queryOptions<WorkflowList>({
  queryKey: readModelKeys.workflows,
  queryFn: () => unwrapResponse(api.GET("/api/workflows")),
  staleTime: 5 * 60_000,
})

export const useWorkflows = () => useQuery(workflowsQueryOptions)

export const useWork = (
  workspaceKey: string | null,
  project: string | undefined,
  segment: WorkSegment,
) =>
  useQuery<WorkView>({
    queryKey: readModelKeys.work(workspaceKey, project, segment),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/workspaces/{key}/work", {
          params: {
            path: { key: workspaceKey ?? "" },
            query: {
              segment,
              ...(project === undefined ? {} : { project }),
            },
          },
        }),
      ),
    enabled: workspaceKey !== null,
    placeholderData: keepPreviousData,
  })

export const useCreateWorkspaceIntent = (workspaceKey: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateIntentInput) =>
      unwrapResponse(
        api.POST("/api/workspaces/{key}/intents", {
          params: { path: { key: workspaceKey } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["work"] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useIntentList = (filters: IntentFilters, options: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: readModelKeys.intents(filters),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents", {
          params: { query: filters },
        }),
      ),
    enabled: options.enabled ?? true,
  })

export const useIntentPages = (filters: {
  project?: string
  stage?: StageKindValue
}) =>
  useInfiniteQuery({
    queryKey: readModelKeys.intents({
      project: filters.project,
      stage: filters.stage,
      limit: 50,
    }),
    queryFn: ({ pageParam }) =>
      unwrapResponse(
        api.GET("/api/intents", {
          params: {
            query: {
              ...filters,
              limit: 50,
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
            },
          },
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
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

export const useIntentMessageHistory = (intentId: string) =>
  useInfiniteQuery({
    queryKey: readModelKeys.intentMessages(intentId),
    queryFn: ({ pageParam }) =>
      unwrapResponse(
        api.GET("/api/intents/{id}/messages", {
          params: {
            path: { id: intentId },
            query: {
              limit: 50,
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
            },
          },
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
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

export const useRunnerGroups = (intentId: string, enabled = true) =>
  useQuery<RunnerGroupList>({
    queryKey: readModelKeys.runnerGroups(intentId),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents/{id}/runner-groups", { params: { path: { id: intentId } } }),
      ),
    enabled: enabled && intentId.length > 0,
  })

export const useQueue = (workspaceKey: string | null, enabled = true) =>
  useQuery<QueueView>({
    queryKey: readModelKeys.queue(workspaceKey ?? ""),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/workspaces/{key}/queue", { params: { path: { key: workspaceKey ?? "" } } }),
      ),
    enabled: enabled && workspaceKey !== null,
    refetchInterval: 30_000,
  })

export const useSearch = (query: string, workspaceKey?: string | null) => {
  const trimmed = query.trim()
  return useQuery({
    queryKey: readModelKeys.search(trimmed, workspaceKey ?? null),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/search", {
          params: {
            query: {
              q: trimmed,
              limit: 50,
              ...(workspaceKey === undefined || workspaceKey === null ? {} : { workspace: workspaceKey }),
            },
          },
        }),
      ),
    enabled: trimmed.length >= 2,
  })
}

export const useRunnerList = () =>
  useQuery<RunnerSummaryList>({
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

export const useAgents = (enabled: boolean) =>
  useQuery<AgentList>({
    queryKey: readModelKeys.adminAgents,
    queryFn: () =>
      unwrapResponse(api.GET("/api/admin/agents", { params: { query: { limit: 50 } } })),
    enabled,
  })

export const useSkills = (enabled: boolean) =>
  useQuery<SkillList>({
    queryKey: readModelKeys.adminSkills,
    queryFn: () =>
      unwrapResponse(api.GET("/api/admin/skills", { params: { query: { limit: 50 } } })),
    enabled,
  })

const useCatalogueInvalidation = () => {
  const queryClient = useQueryClient()
  return {
    queryClient,
    invalidate: () => {
      void queryClient.invalidateQueries({ queryKey: readModelKeys.adminAgents })
      void queryClient.invalidateQueries({ queryKey: readModelKeys.adminSkills })
    },
  }
}

export const useCreateAgent = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: (input: CreateAgentBody) =>
      unwrapResponse(api.POST("/api/admin/agents", { body: input })),
    onSuccess: invalidate,
  })
}

export const useUpdateAgent = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateAgentInput }) =>
      unwrapResponse(api.PATCH("/api/admin/agents/{id}", { params: { path: { id } }, body: input })),
    onSuccess: invalidate,
  })
}

export const useSetAgentEnabled = () => {
  const { queryClient, invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      unwrapResponse(
        api.PATCH("/api/admin/agents/{id}", { params: { path: { id } }, body: { enabled } }),
      ),
    onMutate: async ({ id, enabled }) => {
      await queryClient.cancelQueries({ queryKey: readModelKeys.adminAgents })
      const previous = queryClient.getQueryData<AgentList>(readModelKeys.adminAgents)
      queryClient.setQueryData<AgentList>(readModelKeys.adminAgents, (current) =>
        current === undefined
          ? current
          : {
              ...current,
              items: current.items.map((agent) =>
                agent.id === id ? { ...agent, enabled } : agent,
              ),
            },
      )
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(readModelKeys.adminAgents, context.previous)
      }
    },
    onSettled: invalidate,
  })
}

export const useDeleteAgent = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: (id: string) =>
      expectNoContent(api.DELETE("/api/admin/agents/{id}", { params: { path: { id } } })),
    onSuccess: invalidate,
  })
}

export const useDetachAgentSkill = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: ({ id, slug }: { id: string; slug: string }) =>
      expectNoContent(
        api.DELETE("/api/admin/agents/{id}/skills/{slug}", {
          params: { path: { id, slug } },
        }),
      ),
    onSuccess: invalidate,
  })
}

export const useCreateSkill = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: (input: CreateSkillInput) =>
      unwrapResponse(api.POST("/api/admin/skills", { body: input })),
    onSuccess: invalidate,
  })
}

export const useUpdateSkill = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateSkillInput }) =>
      unwrapResponse(api.PATCH("/api/admin/skills/{id}", { params: { path: { id } }, body: input })),
    onSuccess: invalidate,
  })
}

export const useRefreshSkillSource = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: (id: string) =>
      unwrapResponse(api.POST("/api/admin/skills/{id}/refresh-source", { params: { path: { id } } })),
    onSuccess: invalidate,
  })
}

export const useDeleteSkill = () => {
  const { invalidate } = useCatalogueInvalidation()
  return useMutation({
    mutationFn: (id: string) =>
      expectNoContent(api.DELETE("/api/admin/skills/{id}", { params: { path: { id } } })),
    onSuccess: invalidate,
  })
}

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

export const useBatchPause = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ runnerId, input }: { runnerId: string; input: BatchPauseInput }) =>
      unwrapResponse(
        api.PUT("/api/runners/{id}/batch-pause", {
          params: { path: { id: runnerId } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: readModelKeys.runners })
      void queryClient.invalidateQueries({ queryKey: ["workspaces", "queue"] })
    },
  })
}

export type NotificationFilters = {
  unread?: boolean
  status?: "unread" | "read" | "resolved" | "history"
  cursor?: string
  limit?: number
  sort?: "newest" | "unread_first"
}

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (filters: NotificationFilters, workspaceKey: string | null) =>
    ["notifications", "list", filters, workspaceKey ?? "all"] as const,
  unreadCount: (workspaceKey: string | null) =>
    ["notifications", "unread-count", workspaceKey ?? "all"] as const,
}

type NotificationQuery = {
  cursor?: string
  limit?: number
  unread?: "true" | "false"
  status?: "unread" | "read" | "resolved" | "history"
  sort?: "newest" | "unread_first"
}

const notificationQuery = (
  filters: NotificationFilters,
  workspaceKey: string | null,
): NotificationQuery => ({
  ...(filters.cursor === undefined ? {} : { cursor: filters.cursor }),
  ...(filters.limit === undefined ? {} : { limit: filters.limit }),
  ...(filters.unread === undefined ? {} : { unread: filters.unread ? "true" : "false" }),
  ...(filters.status === undefined ? {} : { status: filters.status }),
  ...(filters.sort === undefined ? {} : { sort: filters.sort }),
  ...(workspaceKey === null ? {} : { workspace: workspaceKey }),
})

export const useNotifications = (
  filters: NotificationFilters = {},
  workspaceKey: string | null = null,
) =>
  useQuery<NotificationList>({
    queryKey: notificationKeys.list(filters, workspaceKey),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/notifications", {
          params: { query: notificationQuery(filters, workspaceKey) },
        }),
      ),
    placeholderData: keepPreviousData,
  })

export const useActiveNotifications = (workspaceKey: string | null) =>
  useQuery({
    queryKey: ["notifications", "active", workspaceKey ?? "all"],
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/workspaces/{key}/notifications/active", {
          params: { path: { key: workspaceKey ?? "" } },
        }),
      ),
    enabled: workspaceKey !== null,
    refetchInterval: 30_000,
  })

export const useUnreadCount = (workspaceKey: string | null = null) =>
  useQuery<{ count: number }>({
    queryKey: notificationKeys.unreadCount(workspaceKey),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/notifications/unread-count", {
          params: { query: workspaceKey === null ? {} : { workspace: workspaceKey } },
        }),
      ),
  })

type NotificationSnapshot = {
  previous: [readonly unknown[], unknown][]
  wasUnread: boolean
}

const isCachedUnread = (queryClient: QueryClient, notificationId: string): boolean => {
  for (const [, data] of queryClient.getQueriesData({ queryKey: notificationKeys.all })) {
    if (data === null || typeof data !== "object" || !("items" in data)) continue
    const list = data as NotificationList
    const item = list.items.find((entry) => entry.id === notificationId)
    if (item !== undefined) return item.status === "unread"
  }
  return false
}

const markReadInCache = (data: unknown, notificationId: string, readAt: string): unknown => {
  if (data === null || typeof data !== "object") return data
  if ("items" in data) {
    const list = data as NotificationList
    const item = list.items.find((entry) => entry.id === notificationId)
    if (item === undefined || item.status !== "unread") return data
    return {
      ...list,
      items: list.items.map((entry) =>
        entry.id === notificationId ? { ...entry, status: "read" as const, readAt } : entry,
      ),
      unreadCount: Math.max(0, list.unreadCount - 1),
    }
  }
  if ("count" in data) {
    const counter = data as { count: number }
    if (typeof counter.count !== "number") return data
    return { ...counter, count: Math.max(0, counter.count - 1) }
  }
  return data
}

const markAllReadInCache = (data: unknown, readAt: string): unknown => {
  if (data === null || typeof data !== "object") return data
  if ("items" in data) {
    const list = data as NotificationList
    return {
      ...list,
      items: list.items.map((entry) =>
        entry.status === "unread" ? { ...entry, status: "read" as const, readAt } : entry,
      ),
      unreadCount: 0,
    }
  }
  if ("count" in data) {
    const counter = data as { count: number }
    if (typeof counter.count !== "number") return data
    return { ...counter, count: 0 }
  }
  return data
}

const rollbackNotifications = (queryClient: QueryClient, snapshot: NotificationSnapshot): void => {
  for (const [key, data] of snapshot.previous) {
    queryClient.setQueryData(key, data)
  }
}

export const useMarkNotificationRead = () => {
  const queryClient = useQueryClient()
  return useMutation<NotificationReadAck, Error, string, NotificationSnapshot>({
    mutationFn: (notificationId) =>
      unwrapResponse(
        api.PATCH("/api/notifications/{id}/read", { params: { path: { id: notificationId } } }),
      ),
    onMutate: async (notificationId) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all })
      const previous = queryClient.getQueriesData({ queryKey: notificationKeys.all })
      const readAt = new Date().toISOString()
      const wasUnread = isCachedUnread(queryClient, notificationId)
      if (wasUnread) {
        queryClient.setQueriesData({ queryKey: notificationKeys.all }, (data) =>
          markReadInCache(data, notificationId, readAt),
        )
      }
      return { previous, wasUnread }
    },
    onError: (_error, _notificationId, snapshot) => {
      if (snapshot === undefined) return
      rollbackNotifications(queryClient, snapshot)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all })
    },
  })
}

export const useMarkAllNotificationsRead = () => {
  const queryClient = useQueryClient()
  return useMutation<NotificationReadAll, Error, void, NotificationSnapshot>({
    mutationFn: () => unwrapResponse(api.POST("/api/notifications/read-all")),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all })
      const previous = queryClient.getQueriesData({ queryKey: notificationKeys.all })
      const readAt = new Date().toISOString()
      queryClient.setQueriesData({ queryKey: notificationKeys.all }, (data) =>
        markAllReadInCache(data, readAt),
      )
      return { previous, wasUnread: true }
    },
    onError: (_error, _variables, snapshot) => {
      if (snapshot === undefined) return
      rollbackNotifications(queryClient, snapshot)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all })
    },
  })
}
