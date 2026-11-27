import { useTranslation } from "react-i18next"
import { useTheme } from "../../theme/ThemeProvider"
import type { ThemeMode } from "../../theme/theme"

const THEME_MODES: readonly ThemeMode[] = ["light", "dark", "system"]

export const LanguageChoice = () => {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage === "en" ? "en" : "ru"

  return (
    <div className="p-choice" role="group" aria-label={t("language.label")}>
      {(["ru", "en"] as const).map((locale) => (
        <button
          key={locale}
          type="button"
          className="p-choice__option"
          aria-pressed={current === locale}
          onClick={() => {
            void i18n.changeLanguage(locale)
          }}
        >
          {t(`language.${locale}`)}
        </button>
      ))}
    </div>
  )
}

export const ThemeChoice = () => {
  const { t } = useTranslation()
  const { mode, setMode } = useTheme()

  return (
    <div className="p-choice" role="group" aria-label={t("theme.label")}>
      {THEME_MODES.map((value) => (
        <button
          key={value}
          type="button"
          className="p-choice__option"
          aria-pressed={mode === value}
          onClick={() => setMode(value)}
        >
          {t(`theme.${value}`)}
        </button>
      ))}
    </div>
  )
}
