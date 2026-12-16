import { useTranslation } from "react-i18next"
import { StatusDot } from "../../ui/primitives/StatusDot"
import { useShellStream } from "./ShellStreamContext"

export const ShellLiveFooter = () => {
  const { t } = useTranslation()
  const stream = useShellStream()
  const live = stream === "open"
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
      {stateLabel === null ? null : <p className="p-shell__live-state">{stateLabel}</p>}
    </footer>
  )
}
