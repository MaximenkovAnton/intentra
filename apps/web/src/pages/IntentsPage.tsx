import { Link, useNavigate, useSearch } from "@tanstack/react-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useIntentPages, useMeContext } from "../api/readModels"
import { STAGE_KINDS } from "../api/types"
import type { IntentSummary } from "../api/types"
import { canEdit } from "../auth/permissions"
import { IntentCreateDialog } from "../components/IntentCreateDialog"
import { IntentRow } from "../components/intent/IntentRow"
import { StatusBadge } from "../components/StatusBadge"
import { LiveStatusBanner, useOnline } from "../components/LiveStatusBanner"
import { useShellStream } from "../components/shell/ShellStreamContext"
import { formatElapsedClock, formatRelativeTime } from "../i18n/time"
import { XIcon } from "../ui/icons"
import { intentTone, priorityTone } from "../ui/status"
import {
  Avatar,
  Banner,
  Button,
  Checkbox,
  EmptyState,
  Input,
  Listbox,
  Popover,
  Skeleton,
} from "../ui/primitives"
import {
  INTENT_GROUPS,
  REVEAL_STEP,
  allIntents,
  canonicalSearch,
  dotsFor,
  dotsLabel,
  groupIntents,
  groupOf,
  groupsParam,
  matchesAuthor,
  matchesQuery,
  parseGroups,
  readReveal,
  resetReveal,
  shownGroups,
  writeReveal,
} from "./intentList"
import type { IntentGroup, IntentsSearch } from "./intentList"

const SEARCH_DEBOUNCE_MS = 180

export const IntentsPage = () => {
  const { t, i18n } = useTranslation()
  const search = useSearch({ strict: false }) as IntentsSearch
  const navigate = useNavigate()
  const context = useMeContext()
  const online = useOnline()
  const stream = useShellStream()
  const locale = i18n.resolvedLanguage ?? "ru"
  const now = new Date()

  const q = search.q ?? ""
  const author = search.author ?? "me"
  const myId = context.data?.user.id
  const selectedGroups = useMemo(() => parseGroups(search.status), [search.status])
  const revealKey = canonicalSearch({
    q,
    status: selectedGroups,
    project: search.project,
    stage: search.stage,
    author: search.author,
  })

  const intents = useIntentPages({ project: search.project, stage: search.stage })
  const { hasNextPage, isPending, isFetchingNextPage, isError, fetchNextPage } = intents

  useEffect(() => {
    if (hasNextPage && !isPending && !isFetchingNextPage && !isError) void fetchNextPage()
  }, [hasNextPage, isPending, isFetchingNextPage, isError, fetchNextPage])

  const loaded = useMemo(() => (intents.data?.pages ?? []).flatMap((page) => page.items), [intents.data])
  const authorOptions = useMemo(() => {
    const byId = new Map<string, string>()
    for (const intent of loaded) byId.set(intent.author.userId, intent.author.name)
    if (context.data !== undefined) byId.set(context.data.user.id, context.data.user.name)
    const authors = [...byId.entries()].sort(
      ([leftId, leftName], [rightId, rightName]) =>
        leftName.localeCompare(rightName, locale) || leftId.localeCompare(rightId),
    )
    return [
      { value: "me", label: t("intents.index.filterMine") },
      { value: "all", label: t("intents.index.filterAll") },
      ...authors.map(([id, name]) => ({ value: id, label: name })),
    ]
  }, [loaded, context.data, locale, t])
  const matching = useMemo(
    () =>
      loaded.filter(
        (intent) =>
          (selectedGroups.length === 0 || selectedGroups.includes(groupOf(intent.status))) &&
          matchesQuery(intent, q) &&
          matchesAuthor(intent, author, myId),
      ),
    [loaded, selectedGroups, q, author, myId],
  )
  const groups = useMemo(() => groupIntents(matching), [matching])
  const ordered = useMemo(() => allIntents(groups), [groups])

  const [reveal, setReveal] = useState(() => readReveal(revealKey))
  useEffect(() => {
    setReveal(readReveal(revealKey))
  }, [revealKey])
  const shown = Math.min(reveal, ordered.length)
  const visible = useMemo(
    () => shownGroups(groups, ordered, shown),
    [groups, ordered, shown],
  )

  const revealMore = useCallback(() => {
    setReveal((current) => {
      const next = Math.min(ordered.length, current + REVEAL_STEP)
      writeReveal(revealKey, next)
      return next
    })
  }, [ordered.length, revealKey])

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const node = sentinelRef.current
    if (node === null || typeof IntersectionObserver === "undefined") return
    if (shown >= ordered.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) revealMore()
      },
      { rootMargin: "320px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [revealMore, shown, ordered.length])

  const writtenQ = useRef(q)
  const [query, setQuery] = useState(q)
  useEffect(() => {
    if (q !== writtenQ.current) {
      writtenQ.current = q
      setQuery(q)
    }
  }, [q])

  const applySearch = useCallback(
    (patch: Partial<IntentsSearch>) => {
      const next: IntentsSearch = {
        q: search.q,
        status: search.status,
        project: search.project,
        stage: search.stage,
        author: search.author,
        ...patch,
      }
      resetReveal(
        canonicalSearch({
          q: next.q ?? "",
          status: parseGroups(next.status),
          project: next.project,
          stage: next.stage,
          author: next.author,
        }),
      )
      void navigate({ to: "/intents", search: next, replace: true })
    },
    [search.q, search.status, search.project, search.stage, search.author, navigate],
  )

  useEffect(() => {
    if (query.trim() === q) return
    const timer = setTimeout(() => {
      const nextQ = query.trim()
      writtenQ.current = nextQ
      applySearch({ q: nextQ === "" ? undefined : nextQ })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [query, q, applySearch])

  const toggleGroup = (group: IntentGroup, checked: boolean) => {
    const next = checked
      ? groupsParam([...selectedGroups, group])
      : groupsParam(selectedGroups.filter((entry) => entry !== group))
    applySearch({ status: next })
  }

  const resetFilters = () => {
    applySearch({
      q: undefined,
      status: undefined,
      project: undefined,
      stage: undefined,
      author: undefined,
    })
  }

  const projects = context.data?.projects ?? []
  const editableProjects = projects.filter((project) => canEdit(project.role))
  const selectedProject = projects.find((project) => project.key === search.project)
  const createProject =
    selectedProject ?? (search.project === undefined ? editableProjects[0] : undefined)
  const canCreate = createProject !== undefined && canEdit(createProject.role)
  const createProjectKey = createProject !== undefined && canCreate ? createProject.key : null
  const [isCreating, setIsCreating] = useState(false)

  const filterCount =
    (selectedGroups.length > 0 ? 1 : 0) +
    (search.project === undefined ? 0 : 1) +
    (search.stage === undefined ? 0 : 1) +
    (search.author === undefined ? 0 : 1)
  const filterLabel =
    filterCount === 0
      ? t("intents.index.filters")
      : t("intents.index.filtersCount", { count: filterCount })
  const hasFilters =
    q !== "" ||
    selectedGroups.length > 0 ||
    search.project !== undefined ||
    search.stage !== undefined ||
    search.author !== undefined

  const timeFor = (intent: IntentSummary): { value: string; title: string } => {
    const group = groupOf(intent.status)
    if (group === "active") {
      return { value: formatElapsedClock(intent.elapsedMs), title: t("intents.index.timeInState") }
    }
    if (group === "queued") {
      return {
        value: formatRelativeTime(intent.createdAt, now, locale),
        title: t("intents.index.timeQueued"),
      }
    }
    if (intent.acceptedAt !== null) {
      return {
        value: formatRelativeTime(intent.acceptedAt, now, locale),
        title: t("intents.index.timeCompleted"),
      }
    }
    return { value: "—", title: t("intents.index.timeUnknown") }
  }

  const loading = isPending || (hasNextPage && !isError) || (author === "me" && context.isPending)
  const firstPageError = isError && (intents.data === undefined || hasNextPage)
  const stale = isError && !hasNextPage && intents.data !== undefined

  return (
    <section className="p-screen" aria-labelledby="intents-title">
      <header className="p-screen__header">
        <div className="p-screen__heading">
          <h1 id="intents-title">{t("intents.title")}</h1>
          {search.project === undefined ? null : (
            <p className="p-screen__meta">{t("intents.subtitle", { key: search.project })}</p>
          )}
        </div>
      </header>
      <LiveStatusBanner stream={stream} online={online} />
      {context.isSuccess && createProjectKey === null ? (
        <p className="p-screen__meta">{t("intents.viewerReadOnly")}</p>
      ) : null}
      <div className="p-intents-toolbar">
        <div className="p-intents-toolbar__search">
          <Input
            type="search"
            label={t("intents.index.searchLabel")}
            placeholder={t("intents.index.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query === "" ? null : (
            <button
              type="button"
              className="p-intents-toolbar__clear"
              aria-label={t("intents.index.searchClear")}
              onClick={() => {
                writtenQ.current = ""
                setQuery("")
                applySearch({ q: undefined })
              }}
            >
              <XIcon />
            </button>
          )}
        </div>
        <div className="p-intents-toolbar__actions">
          <Popover
            trigger={
              <button type="button" className="p-button p-button--secondary p-button--md">
                {filterLabel}
              </button>
            }
            label={filterLabel}
            closeLabel={t("common.close")}
            className="p-intents-filters"
          >
            <div
              role="group"
              aria-label={t("intents.index.filterState")}
              className="p-intents-filters__section"
            >
              <p className="p-intents-filters__label">{t("intents.index.filterState")}</p>
              <div className="p-intents-filters__stack">
                {INTENT_GROUPS.map((group) => (
                  <Checkbox
                    key={group}
                    variant="card"
                    label={t(`intents.index.groups.${group}`)}
                    checked={selectedGroups.includes(group)}
                    onChange={(checked) => toggleGroup(group, checked)}
                  />
                ))}
              </div>
            </div>
            <Listbox
              label={t("intents.index.filterProject")}
              value={search.project ?? ""}
              onValueChange={(next) => {
                applySearch({ project: next === "" ? undefined : next })
              }}
              options={[
                { value: "", label: t("intents.index.filterAll") },
                ...projects.map((project) => ({ value: project.key, label: project.name })),
              ]}
            />
            <Listbox
              label={t("intents.index.filterStage")}
              value={search.stage ?? ""}
              onValueChange={(next) => {
                applySearch({
                  stage: STAGE_KINDS.find((value) => value === next),
                })
              }}
              options={[
                { value: "", label: t("intents.index.filterAll") },
                ...STAGE_KINDS.map((value) => ({
                  value,
                  label: t(`intent.build.stageKinds.${value}`),
                })),
              ]}
            />
            <Listbox
              label={t("intents.index.filterAuthor")}
              value={author}
              onValueChange={(next) => {
                applySearch({ author: next === "me" ? undefined : next })
              }}
              options={authorOptions}
              placeholder={t("intents.index.filterAuthorUnknown")}
            />
            <p className="p-intents-filters__note">{t("intents.index.filterNote")}</p>
            <div className="p-intents-filters__reset">
              <Button size="sm" variant="secondary" onClick={resetFilters}>
                {t("intents.index.filterReset")}
              </Button>
            </div>
          </Popover>
          {createProjectKey === null ? null : (
            <Button disabled={!online} onClick={() => setIsCreating(true)}>
              {t("shell.newIntent")}
            </Button>
          )}
        </div>
      </div>
      {firstPageError ? (
        <Banner
          severity="actionError"
          action={
            <Button size="sm" variant="secondary" onClick={() => void intents.refetch()}>
              {t("intents.retry")}
            </Button>
          }
        >
          {t("intents.loadError")}
        </Banner>
      ) : null}
      {stale ? (
        <Banner
          severity="warning"
          action={
            <Button size="sm" variant="secondary" onClick={() => void intents.refetch()}>
              {t("intents.refresh")}
            </Button>
          }
        >
          {t("common.staleData")}
        </Banner>
      ) : null}
      {loading ? (
        <section className="p-screen__section" aria-busy="true" aria-label={t("intents.title")}>
          <Skeleton lines={4} />
        </section>
      ) : null}
      {!loading && !firstPageError && intents.data !== undefined ? (
        <section className="p-screen__section" aria-busy={intents.isFetching || undefined}>
          {ordered.length === 0 ? (
            loaded.length > 0 && author === "me" && !hasFilters ? (
              <EmptyState
                title={t("intents.index.emptyMineTitle")}
                description=""
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => applySearch({ author: "all" })}
                  >
                    {t("intents.index.filterAll")}
                  </Button>
                }
              />
            ) : hasFilters ? (
              <EmptyState
                title={t("intents.index.noMatchTitle")}
                description={t("intents.index.noMatchDescription")}
                action={
                  <Button size="sm" variant="secondary" onClick={resetFilters}>
                    {t("intents.index.reset")}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title={t("intents.index.emptyAll")}
                description=""
              />
            )
          ) : (
            <>
              {INTENT_GROUPS.map((group) => {
                const items = visible[group]
                if (items.length === 0) return null
                return (
                  <section key={group} className="p-intents-group">
                    <div className="p-intents-group__head">
                      <h2 className="p-intents-group__title">
                        {t(`intents.index.groups.${group}`)}
                      </h2>
                      <span className="p-intents-group__count" aria-hidden="true">
                        {`· ${groups[group].length}`}
                      </span>
                    </div>
                    <div className="p-intent-row-list">
                      {items.map((intent) => {
                        const states = dotsFor(intent)
                        const time = timeFor(intent)
                        return (
                          <IntentRow
                            key={intent.id}
                            title={intent.title}
                            titleLink={
                              <Link
                                className="p-intent-row__title"
                                to="/intents/$id"
                                params={{ id: intent.id }}
                              >
                                {intent.title}
                              </Link>
                            }
                            states={states}
                            dotsLabel={dotsLabel(states, t)}
                            time={time.value}
                            timeTitle={time.title}
                            subtitle={
                              <span className="p-intent-row__meta">
                                <StatusBadge
                                  label={t(`intents.priority.${intent.priority}`)}
                                  tone={priorityTone(intent.priority)}
                                />
                                <span className="p-intent-row__author">
                                  <Avatar
                                    name={intent.author.name}
                                    src={intent.author.avatarUrl}
                                    size="sm"
                                    decorative
                                  />
                                  {intent.author.name}
                                </span>
                                {group === "done" ? (
                                  <StatusBadge
                                    label={t(`intents.statuses.${intent.status}`)}
                                    tone={intentTone(intent.status)}
                                  />
                                ) : null}
                              </span>
                            }
                            legend={t("intent.dots.legend")}
                            legendRegress={t("intent.dots.legendRegress")}
                            legendTrigger={t("intent.dots.legendTrigger")}
                            closeLabel={t("common.close")}
                          />
                        )
                      })}
                    </div>
                  </section>
                )
              })}
              {shown < ordered.length ? (
                <div className="p-intents-footer" ref={sentinelRef}>
                  <span className="p-intents-footer__spinner" aria-hidden="true" />
                  <span>{t("intents.index.loadMore")}</span>
                </div>
              ) : (
                <div className="p-intents-footer">{t("intents.index.listEnd")}</div>
              )}
            </>
          )}
        </section>
      ) : null}
      {isCreating && createProjectKey !== null ? (
        <IntentCreateDialog projectKey={createProjectKey} onClose={() => setIsCreating(false)} />
      ) : null}
    </section>
  )
}
