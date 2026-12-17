import { useTranslation } from "react-i18next"
import { StatusDot } from "../../ui/primitives/StatusDot"
import { useShellStream } from "./ShellStreamContext"

type ShellLiveFooterProps = {
  onlineRunners?: number
  totalRunners?: number
}

export const ShellLiveFooter = ({
  onlineRunners = 0,
  totalRunners = 0,
}: ShellLiveFooterProps) => {
  const { t } = useTranslation()
  const stream = useShellStream()
  const live = stream === "open"
  const offlineRunners = Math.max(0, totalRunners - onlineRunners)
  const stateLabel =
    stream === "error"
      ? t("shell.live.paused")
      : stream === "connecting"
        ? t("shell.live.connecting")
        : null

  return (
    <footer
      className="p-shell__live"
      role="contentinfo"
      aria-label={t("shell.live.title")}
      data-stream={stream}
    >
      <p className="p-shell__live-line">
        <StatusDot tone={live ? "live" : "warning"} pulse={live} />
        <span>{t("shell.live.title")}</span>
      </p>
      <p className="p-shell__live-runners">
        {t("shell.live.runners", { online: onlineRunners, total: totalRunners })}
        {offlineRunners > 0 ? ` · ${t("shell.live.offlineRunners", { count: offlineRunners })}` : null}
      </p>
      {stateLabel === null ? null : <p className="p-shell__live-state">{stateLabel}</p>}
    </footer>
  )
}
