import { useTranslation } from "react-i18next"
import { useTheme } from "../theme/ThemeProvider"
import { isThemeMode } from "../theme/theme"

export const ThemeToggle = () => {
  const { t } = useTranslation()
  const { mode, setMode } = useTheme()

  return (
    <select
      className="field__select"
      aria-label={t("theme.label")}
      value={mode}
      onChange={(event) => {
        if (isThemeMode(event.target.value)) setMode(event.target.value)
      }}
    >
      <option value="light">{t("theme.light")}</option>
      <option value="dark">{t("theme.dark")}</option>
      <option value="system">{t("theme.system")}</option>
    </select>
  )
}
