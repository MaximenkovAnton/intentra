import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import catalogue from "../generated/cli-catalogue.json"
import { CodeChip } from "../ui/primitives/CodeChip"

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

type CliGroupProps = {
  name: string
  commands: ReadonlyArray<{ path: string; summary: string }>
}

const CliGroup = ({ name, commands }: CliGroupProps) => {
  const { t } = useTranslation()

  return (
    <>
      <h3 className="p-screen__section-title">{name}</h3>
      <ul className="p-screen__rows">
        {commands.map((command) => (
          <li key={command.path} className="p-list-row">
            <CodeChip
              value={`intentra ${command.path}`}
              copyLabel={t("common.copy")}
              copiedLabel={t("common.copied")}
            />
            <span className="p-list-row__meta">{command.summary}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

export const CliPage = () => {
  const { t } = useTranslation()
  const webTarget = `${window.location.origin}/work`

  return (
    <article className="p-screen">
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
      <section className="p-screen__section" aria-labelledby="cli-tree-title">
        <div className="p-screen__heading">
          <h2 id="cli-tree-title" className="p-screen__section-title">
            {t("cli.tree.title")}
          </h2>
          <p className="p-screen__meta">{t("cli.tree.hint")}</p>
        </div>
        {catalogue.groups.map((group) => (
          <CliGroup key={group.name} name={group.name} commands={group.commands} />
        ))}
      </section>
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
