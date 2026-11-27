import { useTranslation } from "react-i18next"
import type { Claim } from "../../api/types"
import { formatDateTime } from "../../i18n/format"
import { Badge, Sheet } from "../../ui/primitives"

const PROBE_LABELS: Readonly<Record<string, string>> = {
  test: "memory.claim.probeTest",
  command: "memory.claim.probeCommand",
  grep: "memory.claim.probeGrep",
  "file-exists": "memory.claim.probeFile",
}

export type ClaimDetailSheetProps = {
  claim: Claim | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const ClaimDetailSheet = ({ claim, open, onOpenChange }: ClaimDetailSheetProps) => {
  const { t, i18n } = useTranslation()
  if (claim === null) return null

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={claim.key}
      closeLabel={t("common.close")}
    >
      <dl className="p-memory-claim__detail">
        <dt>{t(PROBE_LABELS[claim.probe.type] ?? "memory.claim.probeTest")}</dt>
        <dd>{claim.probe.spec}</dd>
        <dt>{t("memory.claim.expected")}</dt>
        <dd>{claim.expected}</dd>
        <dt>{t("memory.claim.verifiedBy")}</dt>
        <dd>{claim.verifiedBy ?? t("memory.claim.noValue")}</dd>
        <dt>{t("memory.claim.verifiedAt")}</dt>
        <dd>
          {claim.verifiedAt === null
            ? t("memory.claim.noValue")
            : formatDateTime(claim.verifiedAt, i18n.language)}
        </dd>
        <dt>{t("memory.claim.commit")}</dt>
        <dd>{claim.commit ?? t("memory.claim.noValue")}</dd>
        <dt>{t("memory.claim.codeRef")}</dt>
        <dd>
          {claim.codeRef === null
            ? t("memory.sourceMissing")
            : `${claim.codeRef.path}${claim.codeRef.symbol === undefined ? "" : `#${claim.codeRef.symbol}`}`}
        </dd>
      </dl>
      <p className="p-memory-claim__statement">{claim.statement}</p>
      <Badge tone={claim.status === "fresh" ? "success" : claim.status === "unverified" ? "neutral" : "danger"}>
        {t(`memory.statuses.${claim.status}`)}
      </Badge>
    </Sheet>
  )
}
