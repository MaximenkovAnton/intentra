import { useTranslation } from "react-i18next"

const ReservedSection = ({ titleKey }: { titleKey: string }) => {
  const { t } = useTranslation()
  return (
    <section className="p-reserved">
      <h1 className="p-reserved__title">{t(titleKey)}</h1>
      <p className="p-reserved__message">{t("stub.message")}</p>
    </section>
  )
}

export const OverviewStub = () => <ReservedSection titleKey="titles.overview" />

export const IntentContextStub = () => <ReservedSection titleKey="titles.intentContext" />

export const IntentExecutionStub = () => <ReservedSection titleKey="titles.intentExecution" />

export const IntentAcceptanceStub = () => <ReservedSection titleKey="titles.intentAcceptance" />

export const IntentOfficeStub = () => <ReservedSection titleKey="titles.intentOffice" />
