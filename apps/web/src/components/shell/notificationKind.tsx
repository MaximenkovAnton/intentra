import type { NotificationItem } from "../../api/types"
import { AlertIcon, CheckIcon, IntentIcon, RunnerIcon } from "../../ui/icons"
import type { IconComponent } from "../../ui/icons"

type NotificationKind = NotificationItem["kind"]

const KIND_ICONS: Record<NotificationKind, IconComponent> = {
  escalation: IntentIcon,
  acceptance: CheckIcon,
  gate_failed: AlertIcon,
  runner_offline: RunnerIcon,
}

export const NotificationKindIcon = ({ kind }: { kind: NotificationKind }) => {
  const Icon = KIND_ICONS[kind]
  return (
    <span
      className={["p-notification-row__kind-icon", `p-notification-row__kind-icon--${kind}`]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
    >
      <Icon />
    </span>
  )
}
