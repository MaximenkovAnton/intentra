import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "@tanstack/react-router"
import { useApiErrorMessage } from "../../api/errorMessages"
import { useAnswerBatch } from "../../api/queries"
import type { Escalation } from "../../api/types"
import { useOnline } from "../../components/LiveStatusBanner"
import { Button } from "../../ui/primitives/Button"
import { ProjectChip } from "../../ui/primitives/ProjectChip"
import { Textarea } from "../../ui/primitives/Field"

type Draft = {
  optionId?: string
  customAnswer?: string
  unsure?: boolean
  projectKeys?: string[]
}

type DraftMap = Record<string, Draft>

const draftKey = (intentId: string, batchId: string): string =>
  `intent-draft:${intentId}:${batchId}`

const readDraft = (key: string): DraftMap => {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return {}
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === "object" && parsed !== null ? (parsed as DraftMap) : {}
  } catch {
    return {}
  }
}

const isAnswered = (escalation: Escalation, draft: Draft | undefined): boolean => {
  if (draft === undefined) return false
  if (draft.customAnswer !== undefined && draft.customAnswer.trim() !== "") return true
  if (draft.unsure === true) return true
  if (escalation.kind === "scope") return (draft.projectKeys?.length ?? 0) > 0
  return draft.optionId !== undefined
}

const toAnswer = (escalation: Escalation, draft: Draft) => {
  if (draft.customAnswer !== undefined && draft.customAnswer.trim() !== "") {
    return { escalationId: escalation.id, customAnswer: draft.customAnswer.trim() }
  }
  if (draft.unsure === true) return { escalationId: escalation.id, unsure: true as const }
  if (escalation.kind === "scope") {
    return { escalationId: escalation.id, projectKeys: draft.projectKeys ?? [] }
  }
  return { escalationId: escalation.id, optionId: draft.optionId ?? "" }
}

const scopeKeysOf = (escalation: Escalation): string[] => {
  const keys: string[] = []
  for (const option of escalation.options) {
    for (const key of option.projectKeys ?? []) {
      if (!keys.includes(key)) keys.push(key)
    }
  }
  return keys
}

export type BatchQuestionCardProps = {
  intentId: string
  questions: readonly Escalation[]
  canAnswer: boolean
  focusedQuestionId?: string
  onAnswered: (batchId: string) => void
}

export const BatchQuestionCard = ({
  intentId,
  questions,
  canAnswer,
  focusedQuestionId,
  onAnswered,
}: BatchQuestionCardProps) => {
  const { t } = useTranslation()
  const answer = useAnswerBatch(intentId)
  const online = useOnline()
  const apiErrorMessage = useApiErrorMessage()
  const first = questions[0]
  const batchId = first?.batchId ?? ""
  const storageKey = draftKey(intentId, batchId)
  const [drafts, setDrafts] = useState<DraftMap>(() => readDraft(storageKey))
  const [sent, setSent] = useState(false)
  const questionRefs = useRef(new Map<string, HTMLFieldSetElement>())
  const optionRefs = useRef(new Map<string, HTMLButtonElement>())

  useEffect(() => {
    if (Object.keys(drafts).length === 0) return
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(drafts))
    } catch {
      return
    }
  }, [drafts, storageKey])

  useEffect(() => {
    if (focusedQuestionId === undefined) return
    const element = questionRefs.current.get(focusedQuestionId)
    if (element === undefined) return
    element.scrollIntoView({ block: "center" })
    element.querySelector("legend")?.focus()
  }, [focusedQuestionId])

  if (first === undefined) return null

  const optionDetail = (option: Escalation["options"][number]): string[] =>
    [
      option.meaning,
      option.when,
      option.cost === undefined ? undefined : `${t("intent.office.optionCost")}: ${option.cost}`,
      option.risk === undefined ? undefined : `${t("intent.office.optionRisk")}: ${option.risk}`,
      option.reversible === undefined
        ? undefined
        : option.reversible
          ? t("intent.office.reversible")
          : t("intent.office.irreversible"),
    ].filter((line): line is string => line !== undefined)

  if (sent) {
    return (
      <section className="p-intent-block p-batch-card" aria-labelledby="intent-batch-title">
        <h2 id="intent-batch-title" className="p-intent-block__title" tabIndex={-1}>
          {t("intentScreen.batch.title")}
        </h2>
        <p className="p-batch-card__sent" role="status">
          {t("intentScreen.batch.sent")}
        </p>
        <p className="muted">{t("intentScreen.batch.sentHint")}</p>
      </section>
    )
  }

  const answered = questions.filter((question) => isAnswered(question, drafts[question.id])).length
  const complete = answered === questions.length
  const setDraft = (questionId: string, next: Draft) => {
    setDrafts((current) => ({ ...current, [questionId]: next }))
  }

  const submit = () => {
    if (!complete) return
    answer.mutate(
      {
        batchId,
        answers: questions.map((question) => toAnswer(question, drafts[question.id] ?? {})),
      },
      {
        onSuccess: () => {
          setSent(true)
          try {
            window.localStorage.removeItem(storageKey)
          } catch {
            return
          }
          onAnswered(batchId)
        },
      },
    )
  }

  const scopeSelected = (question: Escalation, key: string): boolean =>
    drafts[question.id]?.projectKeys?.includes(key) ?? false

  const toggleScope = (question: Escalation, key: string) => {
    const current = drafts[question.id] ?? {}
    const keys = current.projectKeys ?? []
    setDraft(question.id, {
      projectKeys: keys.includes(key) ? keys.filter((entry) => entry !== key) : [...keys, key],
    })
  }

  const freeAnswerControls = (question: Escalation, draft: Draft) => (
    <>
      {canAnswer ? (
        <div className="p-batch-question__actions">
          <button
            type="button"
            className="p-batch-question__link"
            onClick={() => {
              setDraft(question.id, { customAnswer: draft.customAnswer ?? "" })
            }}
          >
            {t("intentScreen.batch.custom")}
          </button>
          <button
            type="button"
            className="p-batch-question__link"
            onClick={() => {
              setDraft(question.id, { unsure: true })
            }}
          >
            {t("intentScreen.batch.unsure")}
          </button>
        </div>
      ) : null}
      {draft.customAnswer === undefined ? null : (
        <Textarea
          label={t("intentScreen.batch.custom")}
          value={draft.customAnswer}
          disabled={!canAnswer}
          onChange={(event) => {
            setDraft(question.id, { customAnswer: event.target.value })
          }}
        />
      )}
      {draft.unsure === true ? (
        <p className="muted">{t("intentScreen.batch.unsureHint")}</p>
      ) : null}
    </>
  )

  return (
    <section className="p-intent-block p-batch-card" aria-labelledby="intent-batch-title">
      <h2 id="intent-batch-title" className="p-intent-block__title" tabIndex={-1}>
        {t("intentScreen.batch.title")}
      </h2>
      <p className="p-batch-card__progress">
        {t("intentScreen.batch.progress", { done: answered, total: questions.length })}
      </p>
      {questions.map((question, index) => {
        const draft = drafts[question.id] ?? {}
        const recommended = question.options.find(
          (option) => option.id === question.recommendation,
        )
        const recommendedKeys = recommended?.projectKeys ?? []
        const element = (
          <fieldset
            key={question.id}
            className="p-batch-question"
            ref={(node) => {
              if (node === null) questionRefs.current.delete(question.id)
              else questionRefs.current.set(question.id, node)
            }}
          >
            <legend className="p-batch-question__legend" tabIndex={-1}>
              {index + 1}. {question.question}
            </legend>
            <p className="p-batch-question__context">{question.context}</p>
            {question.kind === "scope" ? (
              <>
                <div className="p-batch-question__chips">
                  {scopeKeysOf(question).map((key) => (
                    <ProjectChip
                      key={key}
                      projectKey={
                        recommendedKeys.includes(key)
                          ? `${key} · ${t("intent.office.recommendationText")}`
                          : key
                      }
                      selected={scopeSelected(question, key)}
                      disabled={!canAnswer}
                      onSelect={
                        canAnswer
                          ? () => {
                              toggleScope(question, key)
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
                {freeAnswerControls(question, draft)}
              </>
            ) : (
              <>
                <div
                  className="p-batch-question__options"
                  role="radiogroup"
                  aria-label={question.question}
                >
                  {question.options.map((option, optionIndex) => {
                    const selected = draft.optionId === option.id
                    const selectedIndex = question.options.findIndex(
                      (entry) => entry.id === draft.optionId,
                    )
                    const tabIndex =
                      canAnswer && optionIndex === (selectedIndex >= 0 ? selectedIndex : 0)
                        ? 0
                        : -1
                    const selectOptionAt = (index: number) => {
                      const next = question.options[index]
                      if (next === undefined) return
                      setDraft(question.id, { optionId: next.id })
                      optionRefs.current.get(`${question.id}:${next.id}`)?.focus()
                    }
                    return (
                      <button
                        key={option.id}
                        ref={(node) => {
                          const key = `${question.id}:${option.id}`
                          if (node === null) optionRefs.current.delete(key)
                          else optionRefs.current.set(key, node)
                        }}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={tabIndex}
                        disabled={!canAnswer}
                        className={`p-batch-option${selected ? " p-batch-option--selected" : ""}`}
                        onClick={() => {
                          setDraft(question.id, { optionId: option.id })
                        }}
                        onKeyDown={(event) => {
                          if (!canAnswer) return
                          const total = question.options.length
                          if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                            event.preventDefault()
                            selectOptionAt((optionIndex + 1) % total)
                          } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                            event.preventDefault()
                            selectOptionAt((optionIndex - 1 + total) % total)
                          } else if (event.key === "Home") {
                            event.preventDefault()
                            selectOptionAt(0)
                          } else if (event.key === "End") {
                            event.preventDefault()
                            selectOptionAt(total - 1)
                          }
                        }}
                      >
                        <span className="p-batch-option__label">
                          {option.label}
                          {option.id === question.recommendation ? (
                            <span className="p-batch-option__detail">
                              {t("intentScreen.batch.recommended")}
                            </span>
                          ) : null}
                        </span>
                        {optionDetail(option).map((line) => (
                          <span key={line} className="p-batch-option__detail">
                            {line}
                          </span>
                        ))}
                      </button>
                    )
                  })}
                </div>
                {recommended === undefined ? null : (
                  <p className="p-batch-question__why">
                    {t("intentScreen.batch.whyRecommended", {
                      reason: recommended.meaning ?? recommended.label,
                    })}
                  </p>
                )}
                {freeAnswerControls(question, draft)}
              </>
            )}
          </fieldset>
        )
        return element
      })}
      <div className="p-batch-card__submit">
        {canAnswer ? (
          <>
            <Button
              variant="primary"
              disabled={!complete || !online}
              loading={answer.isPending}
              onClick={submit}
            >
              {t("intentScreen.batch.submitAll")}
            </Button>
            {complete ? null : <p className="hint">{t("intentScreen.batch.incomplete")}</p>}
            {online ? null : <p className="hint">{t("intentScreen.batch.offline")}</p>}
          </>
        ) : (
          <p className="hint">{t("intentScreen.batch.viewer")}</p>
        )}
        <Link className="p-button p-button--ghost p-button--sm" to="/work">
          {t("intentScreen.batch.later")}
        </Link>
      </div>
      {answer.isError ? (
        <p className="field__error" role="alert">
          {apiErrorMessage(answer.error)}
        </p>
      ) : null}
    </section>
  )
}
