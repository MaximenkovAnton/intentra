import { useTranslation } from "react-i18next"
import type { IntentDetail } from "../../api/types"
import { Avatar } from "../../ui/primitives/Avatar"
import { Badge } from "../../ui/primitives/Badge"

export type IntentParticipant = IntentDetail["participants"][number]

export type IntentParticipantsProps = {
  participants: readonly IntentParticipant[] | null | undefined
  meId?: string
}

export const IntentParticipants = ({ participants, meId }: IntentParticipantsProps) => {
  const { t } = useTranslation()
  const list = participants ?? []

  return (
    <section className="p-intent-block" aria-labelledby="intent-participants-title">
      <h2 id="intent-participants-title" className="p-intent-block__title">
        {t("intent.participants.title")}
      </h2>
      <ul className="p-intent-participants">
        {list.map((participant) => (
          <li key={participant.userId} className="p-intent-participants__item">
            <Avatar name={participant.name} src={participant.avatarUrl} size="sm" />
            <span className="p-intent-participants__name">{participant.name}</span>
            {participant.role === "owner" ? (
              <Badge tone="info">{t("intent.participants.owner")}</Badge>
            ) : null}
            {participant.userId === meId ? (
              <Badge tone="neutral">{t("intent.participants.you")}</Badge>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
