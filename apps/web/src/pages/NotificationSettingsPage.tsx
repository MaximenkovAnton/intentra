import { useState } from "react"
import { useTranslation } from "react-i18next"
import type {
  NotificationChannel,
  NotificationKind,
  QuietHoursInput,
} from "@intentra/contracts"
import {
  useChannelSettings,
  useCreatePushSubscription,
  useCreateTelegramLink,
  useDeletePushSubscription,
  useDeleteTelegramLink,
  useUpdateChannelSettings,
  useUpdateTimezone,
} from "../channels/api"
import { pushPermission, requestPushPermission, subscribeChannelPush } from "../channels/push"
import type { PushPermissionState } from "../channels/push"
import { Banner, Button, Card, EmptyState, Input, Select, Skeleton, Switch } from "../ui/primitives"

const KINDS: readonly NotificationKind[] = [
  "escalation",
  "acceptance",
  "gate_failed",
  "runner_offline",
]

const CHANNELS: readonly NotificationChannel[] = ["push", "telegram", "email"]

const supportedTimeZones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone")
  } catch {
    return ["UTC"]
  }
}

const kindLabel = (t: (key: string) => string, kind: NotificationKind): string =>
  t(`channels.kinds.${kind}`)

const channelLabel = (t: (key: string) => string, channel: NotificationChannel): string =>
  t(`channels.channels.${channel}`)

export const NotificationSettingsPage = () => {
  const { t } = useTranslation()
  const settingsQuery = useChannelSettings()
  const updateSettings = useUpdateChannelSettings()
  const updateTimezone = useUpdateTimezone()
  const createSubscription = useCreatePushSubscription()
  const deleteSubscription = useDeletePushSubscription()
  const createTelegramLink = useCreateTelegramLink()
  const deleteTelegramLink = useDeleteTelegramLink()
  const [permission, setPermission] = useState<PushPermissionState>(() => pushPermission())
  const [saveFailed, setSaveFailed] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [linkCode, setLinkCode] = useState<string | null>(null)
  const [linkDeepLink, setLinkDeepLink] = useState<string | null>(null)

  const settings = settingsQuery.data

  const handleToggle = async (kind: NotificationKind, channel: NotificationChannel, enabled: boolean) => {
    setSaveFailed(false)
    if (settings === undefined) return
    if (channel === "push" && enabled) {
      let current = permission
      if (current === "unsupported") return
      if (current === "default") {
        current = await requestPushPermission()
        setPermission(current)
      }
      if (current !== "granted") return
      if (settings.push.publicKey === null) {
        setSaveFailed(true)
        return
      }
      try {
        const subscription = await subscribeChannelPush(settings.push.publicKey)
        await createSubscription.mutateAsync({
          ...subscription,
          label: t("channels.devices.label"),
        })
      } catch {
        setSaveFailed(true)
        return
      }
    }
    try {
      await updateSettings.mutateAsync({ preferences: [{ kind, channel, enabled }] })
    } catch {
      setSaveFailed(true)
    }
  }

  const saveQuietHours = async (input: QuietHoursInput) => {
    setSaveFailed(false)
    try {
      await updateSettings.mutateAsync({ quietHours: input })
    } catch {
      setSaveFailed(true)
    }
  }

  const saveTimezone = async (timezone: string) => {
    setSaveFailed(false)
    try {
      await updateTimezone.mutateAsync(timezone)
    } catch {
      setSaveFailed(true)
    }
  }

  const removeDevice = async (id: string) => {
    setDeleteFailed(false)
    try {
      await deleteSubscription.mutateAsync(id)
    } catch {
      setDeleteFailed(true)
    }
  }

  const requestTelegramLink = async () => {
    setSaveFailed(false)
    try {
      const code = await createTelegramLink.mutateAsync()
      setLinkCode(code.code)
      setLinkDeepLink(code.deepLink)
    } catch {
      setSaveFailed(true)
    }
  }

  const unlinkTelegram = async () => {
    setSaveFailed(false)
    try {
      await deleteTelegramLink.mutateAsync()
      setLinkCode(null)
      setLinkDeepLink(null)
    } catch {
      setSaveFailed(true)
    }
  }

  const unavailableChannels =
    settings === undefined
      ? []
      : CHANNELS.filter((channel) => !settings.channels[channel].available)

  const zones = supportedTimeZones()
  const currentZone = settings?.quietHours.timezone
  const zoneOptions =
    currentZone === undefined || zones.includes(currentZone) ? zones : [currentZone, ...zones]

  return (
    <section className="page" aria-labelledby="channels-title">
      <header className="page__header">
        <h1 id="channels-title">{t("channels.title")}</h1>
        <p className="page__subtitle">{t("channels.subtitle")}</p>
      </header>

      {settingsQuery.isPending ? <Skeleton lines={8} /> : null}
      {settingsQuery.isError ? (
        <Banner
          severity="actionError"
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void settingsQuery.refetch()
              }}
            >
              {t("channels.retry")}
            </Button>
          }
        >
          {t("channels.loadError")}
        </Banner>
      ) : null}

      {settings === undefined ? null : (
        <>
          {unavailableChannels.length > 0 ? (
            <Banner severity="warning">{t("channels.unavailable")}</Banner>
          ) : null}
          {permission === "denied" ? (
            <Banner severity="warning">{t("channels.permissionDenied")}</Banner>
          ) : null}
          {saveFailed ? (
            <Banner severity="actionError">{t("channels.saveError")}</Banner>
          ) : null}
          {deleteFailed ? (
            <Banner severity="actionError">{t("channels.deleteError")}</Banner>
          ) : null}

          <Card title={t("channels.matrix.title")}>
            <p className="p-field__hint">
              {t("channels.matrix.hint", { digestHour: settings.digestHour })}
            </p>
            <div className="p-channels__matrix-scroll">
              <table className="p-channels__matrix">
                <thead>
                  <tr>
                    <th scope="col">{t("channels.matrix.kind")}</th>
                    {CHANNELS.map((channel) => (
                      <th key={channel} scope="col">
                        {channelLabel(t, channel)}
                      </th>
                    ))}
                    <th scope="col">{t("channels.matrix.inApp")}</th>
                  </tr>
                </thead>
                <tbody>
                  {KINDS.map((kind) => {
                    const preference = settings.preferences.find((entry) => entry.kind === kind)
                    if (preference === undefined) return null
                    return (
                      <tr key={kind}>
                        <th scope="row">{kindLabel(t, kind)}</th>
                        {CHANNELS.map((channel) => (
                          <td key={channel}>
                            <Switch
                              checked={preference[channel]}
                              onChange={(checked) => {
                                void handleToggle(kind, channel, checked)
                              }}
                              label={t("channels.matrix.toggle", {
                                kind: kindLabel(t, kind),
                                channel: channelLabel(t, channel),
                              })}
                              disabled={!settings.channels[channel].available}
                            />
                          </td>
                        ))}
                        <td className="p-channels__in-app">
                          {preference.inApp ? t("channels.enabled") : t("channels.disabled")}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title={t("channels.quietHours.title")}>
            <Switch
              checked={settings.quietHours.enabled}
              onChange={(enabled) => {
                void saveQuietHours({ enabled })
              }}
              label={t("channels.quietHours.enabled")}
            />
            <div className="p-channels__quiet-hours">
              <Input
                type="time"
                label={t("channels.quietHours.start")}
                value={settings.quietHours.start}
                onChange={(event) => {
                  void saveQuietHours({ start: event.target.value })
                }}
              />
              <Input
                type="time"
                label={t("channels.quietHours.end")}
                value={settings.quietHours.end}
                onChange={(event) => {
                  void saveQuietHours({ end: event.target.value })
                }}
              />
              <Select
                label={t("channels.quietHours.timezone")}
                value={settings.quietHours.timezone}
                onChange={(event) => {
                  void saveTimezone(event.target.value)
                }}
              >
                {zoneOptions.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </Select>
            </div>
            <p className="p-field__hint">
              {t("channels.quietHours.hint", { digestHour: settings.digestHour })}
            </p>
          </Card>

          <Card title={t("channels.devices.title")}>
            {settings.push.subscriptions.length === 0 ? (
              <EmptyState
                title={t("channels.devices.empty")}
                description={t("channels.devices.emptyHint")}
              />
            ) : (
              <ul className="p-channels__devices">
                {settings.push.subscriptions.map((device) => (
                  <li key={device.id} className="p-channels__device">
                    <span className="p-channels__device-label">
                      {device.label ?? t("channels.devices.fallbackLabel")}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void removeDevice(device.id)
                      }}
                    >
                      {t("channels.devices.delete")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("channels.telegram.title")}>
            {settings.channels.telegram.available ? (
              settings.telegram.linked ? (
                <div className="p-channels__telegram">
                  <p className="p-channels__telegram-user">
                    {t("channels.telegram.linked", { username: settings.telegram.username })}
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      void unlinkTelegram()
                    }}
                  >
                    {t("channels.telegram.unlink")}
                  </Button>
                </div>
              ) : linkCode === null || linkDeepLink === null ? (
                <Button
                  onClick={() => {
                    void requestTelegramLink()
                  }}
                >
                  {t("channels.telegram.link")}
                </Button>
              ) : (
                <div className="p-channels__telegram">
                  <code className="p-channels__code">{linkCode}</code>
                  <a className="p-channels__telegram-link" href={linkDeepLink}>
                    {linkDeepLink}
                  </a>
                  <p className="p-field__hint">{t("channels.telegram.codeHint")}</p>
                </div>
              )
            ) : (
              <p className="p-field__hint">{t("channels.telegram.unavailableHint")}</p>
            )}
          </Card>

          <Card title={t("channels.email.title")}>
            <p className="p-field__hint">{t("channels.email.optOut")}</p>
          </Card>

          <a className="p-channels__inbox" href="/notifications">
            {t("channels.openInbox")}
          </a>
        </>
      )}
    </section>
  )
}
