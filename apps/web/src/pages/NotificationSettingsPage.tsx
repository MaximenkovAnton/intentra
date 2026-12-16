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
} from "../channels/api"
import { pushPermission, requestPushPermission, subscribeChannelPush } from "../channels/push"
import type { PushPermissionState } from "../channels/push"
import { SettingsNav } from "./SettingsPage"
import {
  Banner,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Input,
  Skeleton,
  Switch,
} from "../ui/primitives"

const KINDS: readonly NotificationKind[] = [
  "escalation",
  "acceptance",
  "gate_failed",
  "runner_offline",
]

const CHANNELS: readonly NotificationChannel[] = ["push", "telegram", "email"]

const kindLabel = (t: (key: string) => string, kind: NotificationKind): string =>
  t(`channels.kinds.${kind}`)

const channelLabel = (t: (key: string) => string, channel: NotificationChannel): string =>
  t(`channels.channels.${channel}`)

export const NotificationSettingsPage = () => {
  const { t } = useTranslation()
  const settingsQuery = useChannelSettings()
  const updateSettings = useUpdateChannelSettings()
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

  return (
    <section className="p-screen" aria-labelledby="channels-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <p className="p-screen__meta">{t("channels.eyebrow")}</p>
          <h1 id="channels-title">{t("channels.title")}</h1>
          <p className="p-screen__meta">{t("channels.subtitle")}</p>
        </div>
      </header>

      <div className="p-settings-layout">
        <SettingsNav />
        <div className="p-settings-content">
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

          <Card title={t("channels.events.title")}>
            <p className="p-field__hint">
              {t("channels.events.hint", { digestHour: settings.digestHour })}
            </p>
            <div className="p-channels__events">
              {KINDS.map((kind) => {
                const preference = settings.preferences.find((entry) => entry.kind === kind)
                if (preference === undefined) return null
                return (
                  <fieldset key={kind} className="p-channels__event">
                    <legend className="p-channels__event-title">{kindLabel(t, kind)}</legend>
                    <div className="p-channels__event-choices">
                      <Checkbox
                        checked={preference.inApp}
                        onChange={() => undefined}
                        label={t("channels.channels.inApp")}
                        detail={t("channels.events.alwaysOn")}
                        disabled
                      />
                      {CHANNELS.map((channel) => (
                        <Checkbox
                          key={channel}
                          checked={preference[channel]}
                          onChange={(checked) => {
                            void handleToggle(kind, channel, checked)
                          }}
                          label={channelLabel(t, channel)}
                          disabled={!settings.channels[channel].available}
                        />
                      ))}
                    </div>
                  </fieldset>
                )
              })}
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
            </div>
            <p className="p-field__hint">
              {t("channels.quietHours.hint", { digestHour: settings.digestHour })}
            </p>
            <p className="p-field__hint">
              {t("channels.quietHours.timezoneHint", { timezone: settings.quietHours.timezone })}
            </p>
            <a className="p-channels__timezone-link" href="/settings">
              {t("channels.quietHours.timezoneLink")}
            </a>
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
        </div>
      </div>
    </section>
  )
}
