import { Outlet } from "@tanstack/react-router"
import { lazy, Suspense } from "react"
import { useTranslation } from "react-i18next"
import { SessionExpiryRedirect } from "./SessionExpiryRedirect"

const LazyAppShell = lazy(() =>
  import("./shell/AppShell").then((module) => ({ default: module.AppShell })),
)

export const AuthenticatedShell = () => {
  const { t } = useTranslation()

  return (
    <>
      <SessionExpiryRedirect />
      <Suspense
        fallback={
          <main className="p-status" aria-busy="true">
            <p role="status">{t("common.loading")}</p>
          </main>
        }
      >
        <LazyAppShell>
          <Outlet />
        </LazyAppShell>
      </Suspense>
    </>
  )
}
