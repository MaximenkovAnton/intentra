import { useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { useMe, useUpdateTimezone } from "../api/queries"
import { PwaInstallRow } from "../components/pwa/PwaInstallRow"
import { LanguageChoice, ThemeChoice } from "../components/shell/PreferenceControls"
import { useMotion } from "../motion/MotionProvider"
import { updateManager } from "../pwa/updateManager"
import type { UpdateManager } from "../pwa/updateManager"
import { Banner, Button, Card, Listbox, ListRow, Switch } from "../ui/primitives"

const supportedTimeZones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone")
  } catch {
    return ["UTC"]
  }
}

const PwaUpdateRow = ({ manager = updateManager }: { manager?: UpdateManager }) => {
  const { t } = useTranslation()
  const state = useSyncExternalStore(manager.subscribe, manager.getState, manager.getState)
  if (state.status !== "waiting" && state.status !== "deferred") return null
  return (
    <div className="p-screen__inline">
      <p className="p-screen__meta">{t("pwa.updateAvailableSettings")}</p>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          void manager.requestUpdate()
        }}
      >
        {t("pwa.updateAction")}
      </Button>
      {state.status === "deferred" ? (
        <p className="p-field__hint">{t("pwa.updateBlocked")}</p>
      ) : null}
    </div>
  )
}

export const SettingsPage = () => {
  const { t } = useTranslation()
  const me = useMe()
  const updateTimezone = useUpdateTimezone()
  const { preference, setPreference } = useMotion()
  const [timezoneFailed, setTimezoneFailed] = useState(false)

  const zones = supportedTimeZones()
  const currentZone = me.data?.timezone ?? "UTC"
  const zoneOptions = zones.includes(currentZone) ? zones : [currentZone, ...zones]

  return (
    <section className="page" aria-labelledby="settings-title">
      <header>
        <h1 id="settings-title">{t("settings.title")}</h1>
        <p className="page__subtitle">{t("settings.subtitle")}</p>
      </header>

      <Card title={t("settings.profileTitle")}>
        {me.status === "pending" ? <p role="status">{t("common.loading")}</p> : null}
        {me.status === "error" ? (
          <p className="p-field__error" role="alert">
            {t("errors.UNKNOWN")}
          </p>
        ) : null}
        {me.status === "success" ? (
          <dl className="facts">
            <dt>{t("settings.name")}</dt>
            <dd>{me.data.name}</dd>
            <dt>{t("settings.email")}</dt>
            <dd>{me.data.email}</dd>
            <dt>{t("settings.admin")}</dt>
            <dd>{me.data.isAdmin ? t("settings.adminYes") : t("settings.adminNo")}</dd>
          </dl>
        ) : null}
      </Card>

      <Card title={t("settings.timezone")}>
        {me.status === "success" ? (
          <Listbox
            label={t("settings.timezone")}
            value={currentZone}
            onValueChange={(next) => {
              setTimezoneFailed(false)
              void updateTimezone.mutateAsync(next).catch(() => {
                setTimezoneFailed(true)
              })
            }}
            options={zoneOptions.map((zone) => ({ value: zone, label: zone }))}
          />
        ) : null}
        <p className="p-field__hint">{t("settings.timezoneHint")}</p>
        {timezoneFailed ? (
          <Banner severity="actionError">{t("settings.timezoneError")}</Banner>
        ) : null}
      </Card>

      <Card title={t("settings.locale")}>
        <LanguageChoice />
        <p className="p-field__hint">{t("settings.localeHint")}</p>
      </Card>

      <Card title={t("settings.theme")}>
        <ThemeChoice />
        <Switch
          checked={preference === "on"}
          onChange={(checked) => setPreference(checked ? "on" : "off")}
          label={t("settings.animation")}
        />
        <p className="p-field__hint">{t("settings.animationHint")}</p>
      </Card>

      <Card title={t("settings.notificationsTitle")}>
        <ListRow
          title={t("settings.notificationsLink")}
          href="/settings/notifications"
        />
      </Card>

      <Card title={t("pwa.sectionTitle")}>
        <PwaInstallRow />
        <PwaUpdateRow />
      </Card>

      <Card title={t("settings.usersTitle")}>
        <p className="p-field__hint">{t("settings.usersHint")}</p>
        <p className="p-field__hint">{t("settings.pocketId")}</p>
      </Card>
    </section>
  )
}
