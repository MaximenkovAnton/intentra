import { Fragment, useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../ui/primitives/Button"

const WORKSPACE = "platform"
const OPEN_INTENT = "INT-142"
const RETRY_INTENT = "INT-131"
const COPIED_MS = 1500

type CliBlockId =
  | "work"
  | "open"
  | "answer"
  | "retry"
  | "runners"
  | "memory"
  | "help"
  | "json"
  | "noColor"

const BLOCK_IDS: readonly CliBlockId[] = [
  "work",
  "open",
  "answer",
  "retry",
  "runners",
  "memory",
  "help",
  "json",
  "noColor",
]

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

const commandOf = (id: CliBlockId): string => {
  switch (id) {
    case "work":
      return `intentra work --workspace ${WORKSPACE}`
    case "open":
      return `intentra open ${OPEN_INTENT}`
    case "answer":
      return `intentra answer ${OPEN_INTENT}`
    case "retry":
      return `intentra retry ${RETRY_INTENT}`
    case "runners":
      return `intentra runners --workspace ${WORKSPACE}`
    case "memory":
      return `intentra memory --workspace ${WORKSPACE}`
    case "help":
      return "intentra help"
    case "json":
      return `intentra work --workspace ${WORKSPACE} --json`
    case "noColor":
      return `intentra work --workspace ${WORKSPACE} --no-color`
  }
}

type CliBlockProps = {
  id: CliBlockId
  webTarget: string
}

const CliBlock = ({ id, webTarget }: CliBlockProps) => {
  const { t } = useTranslation()
  const headingId = useId()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const command = commandOf(id)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(command)
    } catch {
      return
    }
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setCopied(false)
    }, COPIED_MS)
  }

  return (
    <section className="p-screen__section" aria-labelledby={headingId}>
      <div className="p-screen__inline">
        <h2 id={headingId} className="p-screen__section-title">
          {t(`cli.blocks.${id}.title`)}
        </h2>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          {copied ? t("common.copied") : t("common.copy")}
        </Button>
      </div>
      <div className="p-codechip">
        <code className="p-codechip__text" title={command}>
          {command}
        </code>
      </div>
      <pre className="spec-body">{t(`cli.blocks.${id}.transcript`, { url: webTarget })}</pre>
    </section>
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
      {BLOCK_IDS.map((id) => (
        <CliBlock key={id} id={id} webTarget={webTarget} />
      ))}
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
