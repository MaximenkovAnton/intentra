import { useTranslation } from "react-i18next"
import type { IntentDetail } from "../../api/types"
import { Avatar } from "../../ui/primitives/Avatar"

export type IntentParticipant = IntentDetail["participants"][number]

export type IntentParticipantsProps = {
  participants: readonly IntentParticipant[] | null | undefined
  meId?: string
}

const VISIBLE_PARTICIPANTS = 3

export const IntentParticipants = ({ participants, meId }: IntentParticipantsProps) => {
  const { t } = useTranslation()
  const list = participants ?? []
  if (list.length === 0) return null
  const visible = list.slice(0, VISIBLE_PARTICIPANTS)
  const hidden = list.slice(VISIBLE_PARTICIPANTS)

  return (
    <ul className="p-intent-participants" aria-label={t("intent.participants.title")}>
      {visible.map((participant) => {
        const label = [
          participant.name,
          participant.role === "owner" ? t("intent.participants.owner") : null,
          participant.userId === meId ? t("intent.participants.you") : null,
        ]
          .filter((part): part is string => part !== null)
          .join(" · ")
        return (
          <li key={participant.userId} className="p-intent-participants__item" title={label}>
            <Avatar name={participant.name} src={participant.avatarUrl} size="sm" decorative />
            <span className="p-visually-hidden">{label}</span>
          </li>
        )
      })}
      {hidden.length === 0 ? null : (
        <li className="p-intent-participants__more">
          <span aria-hidden="true">+{hidden.length}</span>
          <span className="p-visually-hidden">
            {hidden.map((participant) => participant.name).join(", ")}
          </span>
        </li>
      )}
    </ul>
  )
}
