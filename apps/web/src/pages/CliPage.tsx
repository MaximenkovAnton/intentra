import { Fragment } from "react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { i18n } from "../i18n"
import { cliResources } from "../i18n/cli"
import { CodeChip } from "../ui/primitives/CodeChip"

i18n.addResourceBundle("ru", "translation", { cli: cliResources.ru }, true, true)
i18n.addResourceBundle("en", "translation", { cli: cliResources.en }, true, true)

const EXIT_CODES: ReadonlyArray<[string, string]> = [
  ["0", "success"],
  ["1", "failure"],
  ["2", "usage"],
  ["3", "config"],
  ["4", "auth"],
  ["5", "daemon"],
  ["6", "notFound"],
  ["7", "conflict"],
  ["8", "validation"],
]

const EXAMPLE_INTENT_ID = "00000000-0000-4000-8000-000000000142"
const EXAMPLE_QUESTION_ID = "00000000-0000-4000-8000-000000000143"
const OPEN_TARGET = `/intents/${EXAMPLE_INTENT_ID}?q=${EXAMPLE_QUESTION_ID}`
const ANSWER_TARGET = `/intents/${EXAMPLE_INTENT_ID}`

type LineTone = "default" | "warning" | "danger" | "success" | "muted"

const CliLine = ({ tone = "default", children }: { tone?: LineTone; children: ReactNode }) => (
  <p className={tone === "default" ? "p-cli-line" : `p-cli-line p-cli-line--${tone}`}>
    {children}
  </p>
)

const CliCommand = ({ value }: { value: string }) => {
  const { t } = useTranslation()

  return (
    <div className="p-cli-command">
      <span className="p-cli-command__prompt" aria-hidden="true">
        $
      </span>
      <CodeChip value={value} copyLabel={t("common.copy")} copiedLabel={t("common.copied")} />
    </div>
  )
}

const CliCard = ({
  titleKey,
  commandKeys,
  textKey,
}: {
  titleKey: string
  commandKeys: readonly string[]
  textKey?: string
}) => {
  const { t } = useTranslation()

  return (
    <article className="p-cli-card">
      <h2 className="p-cli-card__title">{t(titleKey)}</h2>
      <div className="p-cli-card__commands">
        {commandKeys.map((key) => (
          <CodeChip
            key={key}
            value={t(key)}
            copyLabel={t("common.copy")}
            copiedLabel={t("common.copied")}
          />
        ))}
      </div>
      {textKey === undefined ? null : <p className="p-cli-card__text">{t(textKey)}</p>}
    </article>
  )
}

export const CliPage = () => {
  const { t } = useTranslation()
  const origin = window.location.origin
  const webTarget = `${origin}/work`
  const openHref = `${origin}${OPEN_TARGET}`
  const answerHref = `${origin}${ANSWER_TARGET}`

  return (
    <article className="p-screen p-cli">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <p className="p-screen__meta">{t("cli.eyebrow")}</p>
          <h1>{t("cli.title")}</h1>
          <p className="p-screen__meta">{t("cli.purpose")}</p>
        </div>
        <div className="p-screen__toolbar">
          <a className="p-button p-button--secondary p-button--md" href={webTarget}>
            {webTarget}
          </a>
        </div>
      </header>

      <div className="p-cli-layout">
        <section className="p-cli-transcript" aria-labelledby="cli-transcript-title">
          <h2 id="cli-transcript-title" className="p-visually-hidden">
            {t("cli.transcript.title")}
          </h2>
          <div className="p-cli-terminal">
            <div className="p-cli-terminal__bar">
              <span>macbook-antona · zsh</span>
              <span>intentra 0.9</span>
            </div>
            <div className="p-cli-terminal__body" role="region" aria-label={t("cli.transcript.label")}>
              <div className="p-cli-job">
                <CliCommand value={t("cli.transcript.work.command")} />
                <CliLine tone="warning">{t("cli.transcript.work.needs")}</CliLine>
                <CliLine tone="warning">{t("cli.transcript.work.question")}</CliLine>
                <CliLine tone="danger">{t("cli.transcript.work.failure")}</CliLine>
                <CliLine tone="muted">{t("cli.transcript.work.runner")}</CliLine>
                <CliLine tone="muted">{t("cli.transcript.work.summary")}</CliLine>
                <CliLine tone="muted">{t("cli.transcript.work.lane")}</CliLine>
              </div>

              <div className="p-cli-job">
                <CliCommand value={t("cli.transcript.open.command")} />
                <CliLine>{t("cli.transcript.open.line")}</CliLine>
                <CliLine tone="muted">{t("cli.transcript.open.scope")}</CliLine>
                <CliLine>{t("cli.transcript.open.task")}</CliLine>
                <CliLine tone="warning">{t("cli.transcript.open.question")}</CliLine>
                <CliLine tone="muted">{t("cli.transcript.open.next")}</CliLine>
                <CliLine>
                  {t("cli.transcript.open.browser")}{" "}
                  <a className="p-cli-link" href={openHref}>
                    {OPEN_TARGET}
                  </a>
                </CliLine>
              </div>

              <div className="p-cli-job">
                <CliCommand value={t("cli.transcript.answer.command")} />
                <CliLine tone="success">{t("cli.transcript.answer.sent")}</CliLine>
                <CliLine>
                  {t("cli.transcript.answer.next")}{" "}
                  <a className="p-cli-link" href={answerHref}>
                    {ANSWER_TARGET}
                  </a>
                </CliLine>
              </div>

              <div className="p-cli-job">
                <CliCommand value={t("cli.transcript.retry.command")} />
                <CliLine tone="danger">{t("cli.transcript.retry.line")}</CliLine>
                <CliLine tone="muted">{t("cli.transcript.retry.next")}</CliLine>
              </div>
            </div>
          </div>
        </section>

        <aside className="p-cli-aside" aria-label={t("cli.cards.label")}>
          <CliCard titleKey="cli.cards.create.title" commandKeys={["cli.cards.create.command"]} textKey="cli.cards.create.text" />
          <CliCard titleKey="cli.cards.see.title" commandKeys={["cli.cards.see.command"]} textKey="cli.cards.see.text" />
          <CliCard titleKey="cli.cards.answer.title" commandKeys={["cli.cards.answer.command"]} textKey="cli.cards.answer.text" />
          <CliCard titleKey="cli.cards.recover.title" commandKeys={["cli.cards.recover.command"]} textKey="cli.cards.recover.text" />
          <CliCard titleKey="cli.cards.remember.title" commandKeys={["cli.cards.remember.command"]} textKey="cli.cards.remember.text" />
          <CliCard
            titleKey="cli.cards.more.title"
            commandKeys={["cli.cards.more.runners", "cli.cards.more.help"]}
          />
          <CliCard titleKey="cli.cards.machines.title" commandKeys={[]} textKey="cli.cards.machines.text" />
        </aside>
      </div>

      <section className="p-screen__section" aria-labelledby="cli-exit-codes-title">
        <h2 id="cli-exit-codes-title" className="p-screen__section-title">
          {t("cli.exitCodes.title")}
        </h2>
        <dl className="facts">
          {EXIT_CODES.map(([code, key]) => (
            <Fragment key={code}>
              <dt>
                <code>{code}</code>
              </dt>
              <dd>{t(`cli.exitCodes.${key}`)}</dd>
            </Fragment>
          ))}
        </dl>
      </section>
    </article>
  )
}
