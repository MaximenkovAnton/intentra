import { useTranslation } from "react-i18next"
import type { AcceptanceRowStatus } from "../../pages/intentWorkspace"
import { Badge } from "../../ui/primitives/Badge"
import { acceptanceTone } from "../../ui/status"

const LABEL_KEY: Record<AcceptanceRowStatus, string> = {
  passed: "intent.spec.dodStatuses.pass",
  failed: "intent.spec.dodStatuses.fail",
  pending: "intent.spec.dodStatuses.pending",
  waived: "intent.spec.acStatuses.waived",
  "not-verified": "intent.spec.notVerified",
}

export const AcceptanceRowBadge = ({ status }: { status: AcceptanceRowStatus }) => {
  const { t } = useTranslation()
  return <Badge tone={acceptanceTone(status)}>{t(LABEL_KEY[status])}</Badge>
}
