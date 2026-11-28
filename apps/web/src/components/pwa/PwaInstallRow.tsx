import { useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { getInstallStore } from "../../pwa/install"
import { Button } from "../../ui/primitives"

export const PwaInstallRow = () => {
  const { t } = useTranslation()
  const store = getInstallStore()
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState)

  if (state === "available") {
    return (
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          void store.promptInstall()
        }}
      >
        {t("pwa.install")}
      </Button>
    )
  }
  const label =
    state === "installed"
      ? t("pwa.installed")
      : state === "ios"
        ? t("pwa.installIos")
        : t("pwa.unsupported")
  return <p className="p-screen__meta">{label}</p>
}
