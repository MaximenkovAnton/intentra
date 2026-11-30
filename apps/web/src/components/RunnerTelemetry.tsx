import { useTranslation } from "react-i18next"
import type { Runner } from "../api/types"
import { formatGiB } from "../i18n/format"

export const RunnerTelemetry = ({ runner }: { runner: Runner }) => {
  const { t } = useTranslation()
  const unavailable = t("runners.telemetry.unavailable")
  const agents = runner.adapters.map((adapter) => adapter.label).join(", ")
  const ram =
    runner.memoryUsedBytes === null || runner.memoryTotalBytes === null
      ? unavailable
      : t("runners.telemetry.ramValue", {
          used: formatGiB(runner.memoryUsedBytes),
          total: formatGiB(runner.memoryTotalBytes),
          unit: t("runners.telemetry.unitGib"),
        })
  const rows: ReadonlyArray<readonly [string, string]> = [
    [
      t("runners.telemetry.maxParallel"),
      runner.maxConcurrentJobs === null ? unavailable : String(runner.maxConcurrentJobs),
    ],
    [
      t("runners.telemetry.cpu"),
      runner.cpuLoadPercent === null
        ? unavailable
        : t("runners.telemetry.cpuValue", { value: runner.cpuLoadPercent }),
    ],
    [t("runners.telemetry.ram"), ram],
    [t("runners.telemetry.agents"), agents === "" ? unavailable : agents],
  ]
  return (
    <>
      {rows.map(([label, value]) => (
        <p className="p-screen__inline" key={label}>
          <span className="p-screen__meta">{label}</span>
          <span>{value}</span>
        </p>
      ))}
    </>
  )
}
