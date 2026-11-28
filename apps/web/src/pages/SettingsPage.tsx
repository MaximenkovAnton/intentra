import { useTranslation } from "react-i18next"
import { useMe } from "../api/queries"
import { LanguageChoice, ThemeChoice } from "../components/shell/PreferenceControls"
import { useMotion } from "../motion/MotionProvider"
import { Card, ListRow, Switch } from "../ui/primitives"

export const SettingsPage = () => {
  const { t } = useTranslation()
  const me = useMe()
  const { preference, setPreference } = useMotion()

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

      <Card title={t("settings.usersTitle")}>
        <p className="p-field__hint">{t("settings.usersHint")}</p>
        <p className="p-field__hint">{t("settings.pocketId")}</p>
      </Card>
    </section>
  )
}
