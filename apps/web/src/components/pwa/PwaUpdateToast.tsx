import { useEffect, useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { updateManager } from "../../pwa/updateManager"
import type { UpdateManager } from "../../pwa/updateManager"
import { Toast } from "../../ui/primitives"

export type PwaUpdateToastProps = {
  manager?: UpdateManager
}

export const PwaUpdateToast = ({ manager = updateManager }: PwaUpdateToastProps) => {
  const { t } = useTranslation()
  const state = useSyncExternalStore(manager.subscribe, manager.getState, manager.getState)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    if (state.status === "updating" || state.status === "idle") setBlocked(false)
  }, [state.status])

  if (state.dismissed || (state.status !== "waiting" && state.status !== "deferred")) {
    return null
  }

  return (
    <div className="p-toasts">
      <Toast
        severity="info"
        autoDismiss={false}
        message={blocked ? t("pwa.updateBlocked") : t("pwa.updateAvailable")}
        action={
          blocked
            ? undefined
            : {
                id: "pwa-update-trigger",
                label: t("pwa.updateAction"),
                onClick: () => {
                  void manager.requestUpdate().then((result) => {
                    if (result === "deferred") setBlocked(true)
                  })
                },
              }
        }
        onDismiss={() => {
          manager.dismiss()
        }}
        dismissLabel={t("common.close")}
      />
    </div>
  )
}
