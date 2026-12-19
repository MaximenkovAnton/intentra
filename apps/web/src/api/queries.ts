import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ReplaceRunnerGroupsInput, RunnerGroupList } from "@intentra/contracts"
import { api, expectNoContent, unwrapResponse } from "./client"
import type { components } from "./schema"
import type {
  AnswerBatchInput,
  CreateIntentInput,
  CreateProjectInput,
  IntentAnswerResult,
  IntentDetail,
  IntentPriority,
  JobList,
  Me,
  PostIntentMessageInput,
  ReworkIntentInput,
  UpdatePolicyInput,
  UpdateProjectInput,
} from "./types"
import type { ProjectRole } from "../auth/permissions"

type WorkspaceUpdateInput = components["schemas"]["UpdateWorkspaceInput"]

export const queryKeys = {
  me: ["me"] as const,
  projects: ["projects"] as const,
  project: (key: string) => ["projects", "detail", key] as const,
  projectSources: (key: string) => ["projects", "sources", key] as const,
  study: (key: string) => ["study", key] as const,
  members: (key: string) => ["projects", "members", key] as const,
  workspaces: ["workspaces"] as const,
  workspace: (key: string) => ["workspaces", "detail", key] as const,
  workspaceMembers: (key: string) => ["workspaces", "members", key] as const,
  workspaceInvitations: (key: string) => ["workspaces", "invitations", key] as const,
  runners: ["runners"] as const,
  intents: ["intents"] as const,
  intent: (id: string) => ["intents", "detail", id] as const,
  messages: (id: string) => ["intents", "messages", id] as const,
  spec: (id: string) => ["intents", "spec", id] as const,
  findings: (id: string) => ["intents", "findings", id] as const,
  plan: (id: string) => ["intents", "plan", id] as const,
  evidence: (id: string) => ["intents", "evidence", id] as const,
  memorySearch: (key: string, q: string, kind: string) =>
    ["memory", "search", key, q, kind] as const,
  memoryBundle: (key: string, status: string) => ["memory", "bundle", key, status] as const,
  workspaceMemoryBundle: (key: string, status: string) =>
    ["memory", "workspace", key, "bundle", status] as const,
  workspaceMemorySearch: (key: string, q: string, kind: string) =>
    ["memory", "workspace", key, "search", q, kind] as const,
  memoryGraph: (key: string) => ["memory", "graph", key] as const,
  memoryHealth: ["memory", "health"] as const,
  intentMemory: (id: string) => ["memory", "intent", id] as const,
}

export const meQueryOptions = queryOptions({
  queryKey: queryKeys.me,
  queryFn: () => unwrapResponse(api.GET("/api/auth/me")),
  retry: false,
  staleTime: 60_000,
})

export const useMe = () => useQuery(meQueryOptions)

export const updateProfileTimezone = (timezone: string): Promise<Me> =>
  unwrapResponse(api.PATCH("/api/auth/me", { body: { timezone } }))

export const useUpdateTimezone = () => {
  const queryClient = useQueryClient()
  return useMutation<Me, unknown, string, { previous: Me | undefined }>({
    mutationFn: updateProfileTimezone,
    onMutate: async (timezone) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.me })
      const previous = queryClient.getQueryData<Me>(queryKeys.me)
      if (previous !== undefined) {
        queryClient.setQueryData<Me>(queryKeys.me, { ...previous, timezone })
      }
      return { previous }
    },
    onError: (_error, _timezone, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData<Me>(queryKeys.me, context.previous)
      }
    },
    onSuccess: (me) => {
      queryClient.setQueryData<Me>(queryKeys.me, me)
    },
  })
}

export const useProjects = () =>
  useQuery({
    queryKey: queryKeys.projects,
    queryFn: () => unwrapResponse(api.GET("/api/projects")),
  })

export const useProject = (key: string) =>
  useQuery({
    queryKey: queryKeys.project(key),
    queryFn: () => unwrapResponse(api.GET("/api/projects/{key}", { params: { path: { key } } })),
  })

export const useProjectSources = (key: string) =>
  useQuery({
    queryKey: queryKeys.projectSources(key),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/projects/{key}/sources", { params: { path: { key } } }),
      ),
    enabled: key.length > 0,
  })

export const useUpdateProjectSources = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ key, paths }: { key: string; paths: string[] | null }) =>
      unwrapResponse(
        api.PUT("/api/projects/{key}/sources", {
          params: { path: { key } },
          body: { paths },
        }),
      ),
    onSuccess: (sources, variables) => {
      queryClient.setQueryData(queryKeys.projectSources(variables.key), sources)
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectSources(variables.key) })
      void queryClient.invalidateQueries({ queryKey: ["study"] })
    },
  })
}

export const useStudyOverview = (key: string) =>
  useQuery({
    queryKey: queryKeys.study(key),
    networkMode: "always",
    queryFn: () =>
      unwrapResponse(api.GET("/api/projects/{key}/study", { params: { path: { key } } })),
    enabled: key.length > 0,
  })

export const useRefreshStudy = (key: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(
        api.POST("/api/projects/{key}/study/refresh", { params: { path: { key } } }),
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(queryKeys.study(key), result.overview)
      void queryClient.invalidateQueries({ queryKey: ["study"] })
      void queryClient.invalidateQueries({ queryKey: ["intents"] })
      void queryClient.invalidateQueries({ queryKey: ["memory"] })
    },
  })
}

export const useMembers = (key: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.members(key),
    queryFn: () =>
      unwrapResponse(api.GET("/api/projects/{key}/members", { params: { path: { key } } })),
    enabled: enabled && key.length > 0,
  })

export const intentQueryOptions = (intentId: string) =>
  queryOptions({
    queryKey: queryKeys.intent(intentId),
    queryFn: () =>
      unwrapResponse(api.GET("/api/intents/{id}", { params: { path: { id: intentId } } })),
  })

export const useIntent = (intentId: string) => useQuery(intentQueryOptions(intentId))

export const useSpec = (intentId: string) =>
  useQuery({
    queryKey: queryKeys.spec(intentId),
    queryFn: () =>
      unwrapResponse(api.GET("/api/intents/{id}/spec", { params: { path: { id: intentId } } })),
  })

export const useFindings = (intentId: string) =>
  useQuery({
    queryKey: queryKeys.findings(intentId),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents/{id}/findings", { params: { path: { id: intentId } } }),
      ),
  })

export const usePlan = (intentId: string) =>
  useQuery({
    queryKey: queryKeys.plan(intentId),
    queryFn: () =>
      unwrapResponse(api.GET("/api/intents/{id}/plan", { params: { path: { id: intentId } } })),
  })

export const useEvidence = (intentId: string) =>
  useQuery({
    queryKey: queryKeys.evidence(intentId),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/intents/{id}/evidence", { params: { path: { id: intentId } } }),
      ),
  })

export const useCreateProject = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateProjectInput) => unwrapResponse(api.POST("/api/projects", { body: input })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
      void queryClient.invalidateQueries({ queryKey: ["me", "context"] })
    },
  })
}

export const useUpdateProject = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ key, input }: { key: string; input: UpdateProjectInput }) =>
      unwrapResponse(api.PATCH("/api/projects/{key}", { params: { path: { key } }, body: input })),
    onSuccess: (project, variables) => {
      queryClient.setQueryData(queryKeys.project(variables.key), project)
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })
}

export const useDeleteProject = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (key: string) =>
      expectNoContent(api.DELETE("/api/projects/{key}", { params: { path: { key } } })),
    onSuccess: (_data, key) => {
      queryClient.removeQueries({ queryKey: queryKeys.project(key) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })
}

export const useWorkspace = (key: string) =>
  useQuery({
    queryKey: queryKeys.workspace(key),
    queryFn: () =>
      unwrapResponse(api.GET("/api/workspaces/{key}", { params: { path: { key } } })),
    enabled: key.length > 0,
  })

export const useWorkspaceMembers = (key: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.workspaceMembers(key),
    queryFn: () =>
      unwrapResponse(api.GET("/api/workspaces/{key}/members", { params: { path: { key } } })),
    enabled: enabled && key.length > 0,
  })

export const useWorkspaceInvitations = (key: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.workspaceInvitations(key),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/workspaces/{key}/invitations", { params: { path: { key } } }),
      ),
    enabled: enabled && key.length > 0,
  })

export const useUpdateWorkspace = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ key, input }: { key: string; input: WorkspaceUpdateInput }) =>
      unwrapResponse(
        api.PATCH("/api/workspaces/{key}", { params: { path: { key } }, body: input }),
      ),
    onSuccess: (workspace, variables) => {
      queryClient.setQueryData(queryKeys.workspace(workspace.key), workspace)
      if (workspace.key !== variables.key) {
        queryClient.setQueryData(queryKeys.workspace(variables.key), workspace)
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspaces })
      void queryClient.invalidateQueries({ queryKey: ["me", "context"] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })
}

export const useInviteMember = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      key,
      input,
    }: {
      key: string
      input: { email: string | null; role: ProjectRole }
    }) =>
      unwrapResponse(
        api.POST("/api/workspaces/{key}/invitations", {
          params: { path: { key } },
          body: input,
        }),
      ),
    onSuccess: (_created, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.workspaceInvitations(variables.key),
      })
    },
  })
}

export const useRevokeInvitation = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ key, invitationId }: { key: string; invitationId: string }) =>
      expectNoContent(
        api.DELETE("/api/workspaces/{key}/invitations/{id}", {
          params: { path: { key, id: invitationId } },
        }),
      ),
    onSuccess: (_revoked, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.workspaceInvitations(variables.key),
      })
    },
  })
}

export const useUpdateWorkspaceMember = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      key,
      userId,
      input,
    }: {
      key: string
      userId: string
      input: { role: ProjectRole }
    }) =>
      unwrapResponse(
        api.PATCH("/api/workspaces/{key}/members/{userId}", {
          params: { path: { key, userId } },
          body: input,
        }),
      ),
    onSuccess: (_member, variables) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspaceMembers(variables.key) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspace(variables.key) })
      void queryClient.invalidateQueries({ queryKey: ["me", "context"] })
    },
  })
}

export const useRemoveWorkspaceMember = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ key, userId }: { key: string; userId: string }) =>
      expectNoContent(
        api.DELETE("/api/workspaces/{key}/members/{userId}", {
          params: { path: { key, userId } },
        }),
      ),
    onSuccess: (_removed, variables) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspaceMembers(variables.key) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspace(variables.key) })
      void queryClient.invalidateQueries({ queryKey: ["me", "context"] })
    },
  })
}

const invalidateWorkspaceRemoval = (
  queryClient: ReturnType<typeof useQueryClient>,
  key: string,
): void => {
  void queryClient.invalidateQueries({ queryKey: queryKeys.workspaces })
  void queryClient.invalidateQueries({ queryKey: ["me", "context"] })
  void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
  void queryClient.invalidateQueries({ queryKey: queryKeys.runners })
  void queryClient.invalidateQueries({ queryKey: queryKeys.workspace(key) })
  void queryClient.invalidateQueries({ queryKey: queryKeys.workspaceMembers(key) })
  void queryClient.invalidateQueries({ queryKey: queryKeys.workspaceInvitations(key) })
}

export const useLeaveWorkspace = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (key: string) =>
      expectNoContent(api.POST("/api/workspaces/{key}/leave", { params: { path: { key } } })),
    onSuccess: (_result, key) => {
      invalidateWorkspaceRemoval(queryClient, key)
    },
  })
}

export const useDeleteWorkspace = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (key: string) =>
      expectNoContent(api.DELETE("/api/workspaces/{key}", { params: { path: { key } } })),
    onSuccess: (_result, key) => {
      invalidateWorkspaceRemoval(queryClient, key)
    },
  })
}

export const useAcceptInvitation = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (token: string) =>
      unwrapResponse(api.POST("/api/invitations/accept", { body: { token } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspaces })
      void queryClient.invalidateQueries({ queryKey: ["me", "context"] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })
}

export const useCreateIntent = (projectKey: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateIntentInput) =>
      unwrapResponse(
        api.POST("/api/projects/{key}/intents", {
          params: { path: { key: projectKey } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useUpdateIntentPriority = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (priority: IntentPriority) =>
      unwrapResponse(
        api.PATCH("/api/intents/{id}", {
          params: { path: { id: intentId } },
          body: { priority },
        }),
      ),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
      void queryClient.invalidateQueries({ queryKey: ["work"] })
    },
  })
}

export const useSendIntentMessage = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: PostIntentMessageInput) =>
      unwrapResponse(
        api.POST("/api/intents/{id}/messages", {
          params: { path: { id: intentId } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.messages(intentId) })
    },
  })
}

export const useAnswerBatch = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AnswerBatchInput) =>
      unwrapResponse(
        api.POST("/api/intents/{id}/answers", {
          params: { path: { id: intentId } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
      void queryClient.invalidateQueries({ queryKey: ["work"] })
      void queryClient.invalidateQueries({ queryKey: ["notifications"] })
    },
  })
}

export const useReplaceRunnerGroups = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ReplaceRunnerGroupsInput) =>
      unwrapResponse(
        api.PUT("/api/intents/{id}/runner-groups", {
          params: { path: { id: intentId } },
          body: input,
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData<RunnerGroupList>(["intents", "runner-groups", intentId], data)
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useContinueOnAuto = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (groupId: string) =>
      unwrapResponse(
        api.POST("/api/intents/{id}/runner-groups/{groupId}/continue-on-auto", {
          params: { path: { id: intentId, groupId } },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData<RunnerGroupList>(["intents", "runner-groups", intentId], data)
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useAcceptIntent = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(api.POST("/api/intents/{id}/accept", { params: { path: { id: intentId } } })),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
      void queryClient.invalidateQueries({ queryKey: ["today"] })
    },
  })
}

export const useRetryIntent = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(api.POST("/api/intents/{id}/retry", { params: { path: { id: intentId } } })),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
      void queryClient.invalidateQueries({ queryKey: ["work"] })
    },
  })
}

/** A soft pause stops new offers; the running job finishes and nothing is cancelled. */
export const usePauseIntent = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(api.POST("/api/intents/{id}/pause", { params: { path: { id: intentId } } })),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
      void queryClient.invalidateQueries({ queryKey: ["work"] })
    },
  })
}

/** Continue clears the pause and the dispatcher offers the intent's waiting job again. */
export const useResumeIntent = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(api.POST("/api/intents/{id}/resume", { params: { path: { id: intentId } } })),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
      void queryClient.invalidateQueries({ queryKey: ["work"] })
    },
  })
}

export const useReworkIntent = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ReworkIntentInput) =>
      unwrapResponse(
        api.POST("/api/intents/{id}/rework", {
          params: { path: { id: intentId } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useResumeStage = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(
        api.POST("/api/intents/{id}/stages/resume", { params: { path: { id: intentId } } }),
      ),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.evidence(intentId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useAcceptSpec = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(
        api.POST("/api/intents/{id}/spec/accept", { params: { path: { id: intentId } } }),
      ),
    onSuccess: (intent) => {
      queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
        current === undefined ? current : { ...current, intent },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.evidence(intentId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.findings(intentId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.spec(intentId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

export const useCancelIntent = (intentId: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrapResponse(api.POST("/api/intents/{id}/cancel", { params: { path: { id: intentId } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    },
  })
}

const useIntentAction = (intentId: string) => {
  const queryClient = useQueryClient()
  const settle = (intent: IntentDetail["intent"]): void => {
    queryClient.setQueryData<IntentDetail>(queryKeys.intent(intentId), (current) =>
      current === undefined ? current : { ...current, intent },
    )
    void queryClient.invalidateQueries({ queryKey: queryKeys.intents })
    void queryClient.invalidateQueries({ queryKey: ["today"] })
    void queryClient.invalidateQueries({ queryKey: ["work"] })
  }
  return settle
}

export const useStartIntent = (intentId: string) => {
  const settle = useIntentAction(intentId)
  return useMutation({
    mutationFn: () =>
      unwrapResponse(api.POST("/api/intents/{id}/start", { params: { path: { id: intentId } } })),
    onSuccess: settle,
  })
}

export const useDropIntent = (intentId: string) => {
  const settle = useIntentAction(intentId)
  return useMutation({
    mutationFn: (reason: string) =>
      unwrapResponse(
        api.POST("/api/intents/{id}/drop", {
          params: { path: { id: intentId } },
          body: { reason },
        }),
      ),
    onSuccess: settle,
  })
}

export const useRevokeRunner = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (runnerId: string) =>
      expectNoContent(api.DELETE("/api/runners/{id}", { params: { path: { id: runnerId } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.runners })
    },
  })
}

export const useRotateRunnerToken = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (runnerId: string) =>
      unwrapResponse(
        api.POST("/api/runners/{id}/rotate-token", { params: { path: { id: runnerId } } }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.runners })
    },
  })
}

export const useUpdateRunnerPolicy = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ runnerId, input }: { runnerId: string; input: UpdatePolicyInput }) =>
      expectNoContent(
        api.PUT("/api/runners/{id}/update-policy", {
          params: { path: { id: runnerId } },
          body: input,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.runners })
    },
  })
}

export const useCreateRegistrationToken = (projectKey: string) =>
  useMutation({
    mutationFn: () =>
      unwrapResponse(
        api.POST("/api/projects/{key}/runners/registration-token", {
          params: { path: { key: projectKey } },
        }),
      ),
  })

export const useMemorySearch = (projectKey: string, q: string, kind: string) =>
  useQuery({
    queryKey: queryKeys.memorySearch(projectKey, q, kind),
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/projects/{key}/memory/search", {
          params: {
            path: { key: projectKey },
            query: { q, ...(kind === "" ? {} : { kind: kind as never }) },
          },
        }),
      ),
    enabled: q.length > 0,
  })

export const useMemoryBundle = (projectKey: string, status: string) =>
  useQuery({
    queryKey: queryKeys.memoryBundle(projectKey, status),
    networkMode: "always",
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/projects/{key}/memory/bundle", {
          params: {
            path: { key: projectKey },
            query: status === "" ? {} : { status: status as never },
          },
        }),
      ),
  })

export const useMemoryGraph = (projectKey: string) =>
  useQuery({
    queryKey: queryKeys.memoryGraph(projectKey),
    networkMode: "always",
    queryFn: () =>
      unwrapResponse(
        api.GET("/api/projects/{key}/memory/graph", { params: { path: { key: projectKey } } }),
      ),
  })

export const useMemoryHealth = () =>
  useQuery({
    queryKey: queryKeys.memoryHealth,
    networkMode: "always",
    queryFn: () => unwrapResponse(api.GET("/api/memory/health")),
    staleTime: 30_000,
  })

export const useIntentMemory = (intentId: string) =>
  useQuery({
    queryKey: queryKeys.intentMemory(intentId),
    queryFn: () =>
      unwrapResponse(api.GET("/api/intents/{id}/memory", { params: { path: { id: intentId } } })),
  })

export const useLogout = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrapResponse(api.POST("/api/auth/logout")),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: queryKeys.me })
    },
  })
}

export type { IntentAnswerResult, JobList }
