import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { Link, useLocation } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useMe, useUpdateTimezone } from "../api/queries"
import { PwaInstallRow } from "../components/pwa/PwaInstallRow"
import { LanguageChoice, ThemeChoice } from "../components/shell/PreferenceControls"
import { setShortcutsEnabled, useShortcutsEnabled } from "../components/shell/shortcutsStore"
import { useMotion } from "../motion/MotionProvider"
import { updateManager } from "../pwa/updateManager"
import type { UpdateManager } from "../pwa/updateManager"
import { useDensityPreference } from "../components/shell/useDensityAccount"
import { isDensity } from "../store/density"
import { Banner, Button, Card, Combobox, Segmented, Sheet, Switch } from "../ui/primitives"
import { ChevronDownIcon } from "../ui/icons"

const PHONE_MEDIA_QUERY = "(max-width: 767px)"
const PHONE_MAX_WIDTH = 768

const supportedTimeZones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone")
  } catch {
    return ["UTC"]
  }
}

const timeZoneLabel = (zone: string, locale: string): string => {
  try {
    const localized = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      timeZoneName: "longGeneric",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value
    return localized === undefined || localized === "" ? zone : `${zone} · ${localized}`
  } catch {
    return zone
  }
}

const usePhoneLayout = (): boolean => {
  const [phone, setPhone] = useState(false)

  useEffect(() => {
    const mediaQuery = window.matchMedia(PHONE_MEDIA_QUERY)
    const update = () => {
      setPhone(mediaQuery.matches || window.innerWidth < PHONE_MAX_WIDTH)
    }
    update()
    mediaQuery.addEventListener("change", update)
    return () => {
      mediaQuery.removeEventListener("change", update)
    }
  }, [])

  return phone
}

type TimeZoneFieldProps = {
  zones: readonly string[]
  locale: string
  value: string
  onChange: (zone: string) => void
}

const TimeZoneField = ({ zones, locale, value, onChange }: TimeZoneFieldProps) => {
  const { t } = useTranslation()
  const phone = usePhoneLayout()
  const [sheetOpen, setSheetOpen] = useState(false)
  const options = useMemo(
    () => zones.map((zone) => ({ value: zone, label: timeZoneLabel(zone, locale) })),
    [zones, locale],
  )
  const label = t("settings.timezone")
  const combobox = (
    <Combobox
      label={label}
      value={value}
      options={options}
      onChange={(next) => {
        onChange(next)
        setSheetOpen(false)
      }}
      searchPlaceholder={t("settings.timezoneSearch")}
      emptyText={t("settings.timezoneEmpty")}
    />
  )

  if (!phone) return combobox

  const selected = options.find((option) => option.value === value)
  const valueLabel = selected?.label ?? value

  return (
    <>
      <div className="p-field">
        <span className="p-field__label">{label}</span>
        <button
          type="button"
          className="p-listbox__trigger p-combobox__trigger"
          aria-haspopup="dialog"
          aria-label={`${label}: ${valueLabel}`}
          onClick={() => {
            setSheetOpen(true)
          }}
        >
          <span className="p-listbox__value">{valueLabel}</span>
          <ChevronDownIcon />
        </button>
      </div>
      <Sheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={label}
        closeLabel={t("common.close")}
      >
        {combobox}
      </Sheet>
    </>
  )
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

const SETTINGS_NAV = [
  { to: "/settings", labelKey: "settings.nav.general", exact: true },
  { to: "/settings/notifications", labelKey: "settings.nav.notifications", exact: false },
] as const

export const SettingsNav = () => {
  const { t } = useTranslation()
  const pathname = useLocation().pathname.replace(/\/+$/, "") || "/"

  return (
    <nav className="p-settings-nav" aria-label={t("settings.nav.label")}>
      {SETTINGS_NAV.map((item) => {
        const active = item.exact ? pathname === item.to : pathname.startsWith(item.to)
        return (
          <Link
            key={item.to}
            to={item.to}
            className="p-settings-nav__item"
            activeOptions={{ exact: item.exact }}
            aria-current={active ? "page" : undefined}
          >
            {t(item.labelKey)}
          </Link>
        )
      })}
    </nav>
  )
}

export const SettingsPage = () => {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? "ru"
  const me = useMe()
  const updateTimezone = useUpdateTimezone()
  const { preference, setPreference } = useMotion()
  const shortcutsOn = useShortcutsEnabled()
  const { density, changeDensity } = useDensityPreference()
  const [timezoneFailed, setTimezoneFailed] = useState(false)

  const zones = useMemo(supportedTimeZones, [])
  const currentZone = me.data?.timezone ?? "UTC"
  const zoneOptions = useMemo(
    () => (zones.includes(currentZone) ? zones : [currentZone, ...zones]),
    [zones, currentZone],
  )

  return (
    <section className="p-screen" aria-labelledby="settings-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <p className="p-screen__meta">{t("settings.eyebrow")}</p>
          <h1 id="settings-title">{t("settings.title")}</h1>
          <p className="p-screen__meta">{t("settings.subtitle")}</p>
        </div>
        <div className="p-screen__toolbar">
          <Link className="p-button p-button--secondary p-button--sm" to="/settings/notifications">
            {t("settings.notificationsLink")}
          </Link>
        </div>
      </header>

      <div className="p-settings-layout">
        <SettingsNav />
        <div className="p-settings-content">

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
          <TimeZoneField
            zones={zoneOptions}
            locale={locale}
            value={currentZone}
            onChange={(next) => {
              setTimezoneFailed(false)
              void updateTimezone.mutateAsync(next).catch(() => {
                setTimezoneFailed(true)
              })
            }}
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

      <Card title={t("settings.density")}>
        <Segmented
          label={t("settings.density")}
          value={density}
          onChange={(next) => {
            if (isDensity(next)) changeDensity(next)
          }}
          options={[
            { value: "comfortable", label: t("settings.densityOptions.comfortable") },
            { value: "compact", label: t("settings.densityOptions.compact") },
          ]}
        />
        <p className="p-field__hint">{t("settings.densityHint")}</p>
      </Card>

      <Card title={t("settings.shortcutsCard")}>
        <Switch
          checked={shortcutsOn}
          onChange={setShortcutsEnabled}
          label={t("settings.shortcuts")}
        />
        <p className="p-field__hint">{t("settings.shortcutsHint")}</p>
      </Card>

      <Card title={t("pwa.sectionTitle")}>
        <PwaInstallRow />
        <PwaUpdateRow />
      </Card>

      <Card title={t("settings.usersTitle")}>
        <p className="p-field__hint">{t("settings.usersHint")}</p>
        <p className="p-field__hint">{t("settings.pocketId")}</p>
      </Card>
        </div>
      </div>
    </section>
  )
}
