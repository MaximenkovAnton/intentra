import { useTranslation } from "react-i18next"

const ReservedSection = ({ titleKey, level }: { titleKey: string; level: 1 | 2 }) => {
  const { t } = useTranslation()
  const title = t(titleKey)
  return (
    <section className="p-reserved">
      {level === 1 ? (
        <h1 className="p-reserved__title">{title}</h1>
      ) : (
        <h2 className="p-reserved__title">{title}</h2>
      )}
      <p className="p-reserved__message">{t("stub.message")}</p>
    </section>
  )
}

export const OverviewStub = () => <ReservedSection titleKey="titles.overview" level={1} />

export const IntentOfficeStub = () => <ReservedSection titleKey="titles.intentOffice" level={2} />
