import { Outlet } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { DEFAULT_RETURN_TO } from "../auth/returnTo"
import { BrandLockup } from "../ui/brand"
import { LanguageSwitcher } from "./LanguageSwitcher"
import { ThemeToggle } from "./ThemeToggle"

const LOGIN_HREF = `/api/auth/login?redirect=${encodeURIComponent(DEFAULT_RETURN_TO)}`

export const PublicLayout = ({ children }: { children?: ReactNode }) => {
  const { t } = useTranslation()

  return (
    <div className="p-public">
      <a className="p-skip-link p-public__skip" href="#main-content">
        {t("common.skipToContent")}
      </a>
      <header className="p-public__header">
        <a className="p-public__brand" href="/" aria-label={t("app.name")}>
          <BrandLockup />
        </a>
        <div className="p-public__tools">
          <LanguageSwitcher />
          <ThemeToggle />
          <a className="p-public__signin" href={LOGIN_HREF}>
            {t("auth.signInShort")}
          </a>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="p-public__main">
        {children ?? <Outlet />}
      </main>
      <footer className="p-public__footer">
        <p>{t("auth.providerNote")}</p>
      </footer>
    </div>
  )
}
