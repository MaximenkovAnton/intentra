import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  ChannelPreference,
  ChannelSettings,
  PushSubscriptionInput,
  PushSubscriptionView,
  QuietHours,
  QuietHoursInput,
  TelegramLinkCode,
  TelegramLinkState,
  UpdateChannelSettingsInput,
} from "@intentra/contracts"
import { api, unwrapResponse } from "../api/client"

export const channelKeys = {
  settings: ["channels", "settings"] as const,
}

export const fetchChannelSettings = (): Promise<ChannelSettings> =>
  unwrapResponse(api.GET("/api/channels"))

export const updateChannelSettings = (
  input: UpdateChannelSettingsInput,
): Promise<ChannelSettings> => unwrapResponse(api.PATCH("/api/channels", { body: input }))

export const createPushSubscription = (
  input: PushSubscriptionInput,
): Promise<PushSubscriptionView> =>
  unwrapResponse(api.POST("/api/channels/push/subscriptions", { body: input }))

export const deletePushSubscription = (id: string): Promise<{ removed: boolean }> =>
  unwrapResponse(
    api.DELETE("/api/channels/push/subscriptions/{id}", { params: { path: { id } } }),
  )

export const createTelegramLinkCode = (): Promise<TelegramLinkCode> =>
  unwrapResponse(api.POST("/api/channels/telegram/link"))

export const deleteTelegramLink = (): Promise<TelegramLinkState> =>
  unwrapResponse(api.DELETE("/api/channels/telegram/link"))

export const updateProfileTimezone = (timezone: string): Promise<{ timezone: string | null }> =>
  unwrapResponse(api.PATCH("/api/auth/me", { body: { timezone } }))

const applyQuietHours = (current: QuietHours, input: QuietHoursInput): QuietHours => {
  const next = { ...current }
  if (input.enabled !== undefined) next.enabled = input.enabled
  if (input.start !== undefined) next.start = input.start
  if (input.end !== undefined) next.end = input.end
  return next
}

const applySettingsUpdate = (
  current: ChannelSettings,
  input: UpdateChannelSettingsInput,
): ChannelSettings => {
  const preferences: ChannelPreference[] = current.preferences.map((preference) => {
    const changes = (input.preferences ?? []).filter((change) => change.kind === preference.kind)
    if (changes.length === 0) return preference
    const next = { ...preference }
    for (const change of changes) next[change.channel] = change.enabled
    return next
  })
  return {
    ...current,
    preferences,
    quietHours:
      input.quietHours === undefined
        ? current.quietHours
        : applyQuietHours(current.quietHours, input.quietHours),
  }
}

type SettingsMutation = { previous: ChannelSettings | undefined }

export const useChannelSettings = () =>
  useQuery({
    queryKey: channelKeys.settings,
    queryFn: fetchChannelSettings,
  })

export const useUpdateChannelSettings = () => {
  const queryClient = useQueryClient()
  return useMutation<ChannelSettings, unknown, UpdateChannelSettingsInput, SettingsMutation>({
    mutationFn: updateChannelSettings,
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: channelKeys.settings })
      const previous = queryClient.getQueryData<ChannelSettings>(channelKeys.settings)
      if (previous !== undefined) {
        queryClient.setQueryData<ChannelSettings>(
          channelKeys.settings,
          applySettingsUpdate(previous, input),
        )
      }
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData<ChannelSettings>(channelKeys.settings, context.previous)
      }
    },
    onSuccess: (settings) => {
      queryClient.setQueryData<ChannelSettings>(channelKeys.settings, settings)
    },
  })
}

export const useDeletePushSubscription = () => {
  const queryClient = useQueryClient()
  return useMutation<{ removed: boolean }, unknown, string, SettingsMutation>({
    mutationFn: deletePushSubscription,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: channelKeys.settings })
      const previous = queryClient.getQueryData<ChannelSettings>(channelKeys.settings)
      if (previous !== undefined) {
        queryClient.setQueryData<ChannelSettings>(channelKeys.settings, {
          ...previous,
          push: {
            ...previous.push,
            subscriptions: previous.push.subscriptions.filter((subscription) => subscription.id !== id),
          },
        })
      }
      return { previous }
    },
    onError: (_error, _id, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData<ChannelSettings>(channelKeys.settings, context.previous)
      }
    },
  })
}

export const useCreatePushSubscription = () => {
  const queryClient = useQueryClient()
  return useMutation<PushSubscriptionView, unknown, PushSubscriptionInput>({
    mutationFn: createPushSubscription,
    onSuccess: (created) => {
      queryClient.setQueryData<ChannelSettings>(channelKeys.settings, (current) =>
        current === undefined
          ? current
          : {
              ...current,
              push: {
                ...current.push,
                subscriptions: [
                  ...current.push.subscriptions.filter((subscription) => subscription.id !== created.id),
                  created,
                ],
              },
            },
      )
    },
  })
}

export const useCreateTelegramLink = () =>
  useMutation<TelegramLinkCode, unknown, void>({
    mutationFn: createTelegramLinkCode,
  })

export const useDeleteTelegramLink = () => {
  const queryClient = useQueryClient()
  return useMutation<TelegramLinkState, unknown, void>({
    mutationFn: deleteTelegramLink,
    onSuccess: (state) => {
      queryClient.setQueryData<ChannelSettings>(channelKeys.settings, (current) =>
        current === undefined ? current : { ...current, telegram: state },
      )
    },
  })
}

export const useUpdateTimezone = () => {
  const queryClient = useQueryClient()
  return useMutation<{ timezone: string | null }, unknown, string, SettingsMutation>({
    mutationFn: updateProfileTimezone,
    onMutate: async (timezone) => {
      await queryClient.cancelQueries({ queryKey: channelKeys.settings })
      const previous = queryClient.getQueryData<ChannelSettings>(channelKeys.settings)
      if (previous !== undefined) {
        queryClient.setQueryData<ChannelSettings>(channelKeys.settings, {
          ...previous,
          quietHours: { ...previous.quietHours, timezone },
        })
      }
      return { previous }
    },
    onError: (_error, _timezone, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData<ChannelSettings>(channelKeys.settings, context.previous)
      }
    },
    onSuccess: (_profile, timezone) => {
      queryClient.setQueryData<ChannelSettings>(channelKeys.settings, (current) =>
        current === undefined
          ? current
          : { ...current, quietHours: { ...current.quietHours, timezone } },
      )
    },
  })
}
