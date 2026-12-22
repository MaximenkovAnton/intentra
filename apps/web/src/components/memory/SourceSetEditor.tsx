import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { SourcePathSchema } from "@intentra/contracts"
import { useApiErrorMessage } from "../../api/errorMessages"
import { ApiRequestError } from "../../api/errors"
import { useProjectSources, useUpdateProjectSources } from "../../api/queries"
import type { ProjectSources } from "../../api/types"
import type { ProjectAccess } from "../../auth/permissions"
import { canEdit } from "../../auth/permissions"
import { Banner } from "../../ui/primitives/Banner"
import { Button } from "../../ui/primitives/Button"
import { Input } from "../../ui/primitives/Field"
import { Skeleton } from "../../ui/primitives/Skeleton"

export type SourceSetEditorProps = {
  projectKey: string
  role: ProjectAccess | null
  repoUrl?: string | null
}

type Draft = {
  base: ProjectSources | undefined
  value: ProjectSources
}

const toDraft = (sources: ProjectSources): ProjectSources => ({
  mode: sources.mode,
  paths: [...sources.paths],
})

const sameSources = (left: ProjectSources, right: ProjectSources): boolean =>
  left.mode === right.mode &&
  left.paths.length === right.paths.length &&
  left.paths.every((path, index) => path === right.paths[index])

export const SourceSetEditor = ({
  projectKey,
  role,
  repoUrl,
}: SourceSetEditorProps) => {
  const { t } = useTranslation()
  const apiErrorMessage = useApiErrorMessage()
  const sources = useProjectSources(projectKey)
  const update = useUpdateProjectSources()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [path, setPath] = useState("")
  const [pathError, setPathError] = useState<string | undefined>(undefined)

  const server = sources.data
  const current =
    server === undefined
      ? null
      : draft !== null && draft.base === server
        ? draft.value
        : toDraft(server)
  const editable = canEdit(role) && repoUrl !== null
  const dirty =
    current !== null && server !== undefined && !sameSources(current, toDraft(server))

  const setCurrent = (value: ProjectSources): void => {
    setDraft({ base: server, value })
  }

  const save = (paths: string[] | null): void => {
    update.mutate(
      { key: projectKey, paths },
      {
        onSuccess: () => {
          setDraft(null)
          setPathError(undefined)
        },
      },
    )
  }

  const addPath = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const parsed = SourcePathSchema.safeParse(path)
    if (!parsed.success) {
      setPathError(t("memory.sources.invalidPath"))
      return
    }
    const value = parsed.data.replace(/\/+$/, "")
    const paths = current?.mode === "paths" ? current.paths : []
    setCurrent({ mode: "paths", paths: [...new Set([...paths, value])].sort() })
    setPath("")
    setPathError(undefined)
  }

  const removePath = (value: string): void => {
    const paths = (current?.paths ?? []).filter((item) => item !== value)
    setCurrent({ mode: paths.length === 0 ? "empty" : "paths", paths })
  }

  const modeLabel = ((): string => {
    if (current === null) return ""
    switch (current.mode) {
      case "whole":
        return t("memory.sources.whole")
      case "empty":
        return t("memory.sources.empty")
      case "paths":
        return t("memory.sources.selected", { count: current.paths.length })
    }
  })()

  return (
    <section className="p-memory-sources" aria-labelledby="memory-sources-title">
      <header className="p-memory__section-header">
        <h2 id="memory-sources-title" className="p-memory__section-title">
          {t("memory.sourcesTitle")}
        </h2>
        {current === null ? null : <span className="p-memory__muted">{modeLabel}</span>}
      </header>
      {sources.isPending ? (
        <div role="status" className="p-memory__loading">
          <span className="p-memory__muted">{t("common.loading")}</span>
          <Skeleton lines={2} />
        </div>
      ) : null}
      {sources.isError ? (
        <div className="p-memory__error" role="alert">
          <p>{t("memory.sources.loadError")}</p>
          <Button variant="secondary" onClick={() => void sources.refetch()}>
            {t("memory.sources.retry")}
          </Button>
        </div>
      ) : null}
      {current !== null && current.mode === "paths" ? (
        <ul className="p-memory-sources__list">
          {current.paths.map((item) => (
            <li key={item} className="p-memory-sources__item">
              <code>{item}</code>
              {editable ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`${t("memory.sources.remove")} ${item}`}
                  onClick={() => removePath(item)}
                >
                  {t("memory.sources.remove")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit(role) && repoUrl === null ? (
        <p className="p-memory__hint">{t("memory.sources.noRepository")}</p>
      ) : null}
      {current !== null && editable ? (
        <>
          <form className="p-memory-sources__form" onSubmit={addPath}>
            <Input
              label={t("memory.sources.pathLabel")}
              placeholder={t("memory.sources.pathPlaceholder")}
              value={path}
              error={pathError}
              onChange={(event) => {
                setPath(event.target.value)
                setPathError(undefined)
              }}
            />
            <Button type="submit" variant="secondary">
              {t("memory.sources.add")}
            </Button>
          </form>
          <div className="p-memory-sources__actions">
            <Button
              type="button"
              onClick={() => save(current?.mode === "whole" ? null : (current?.paths ?? []))}
              disabled={!dirty || update.isPending}
            >
              {t("memory.sources.save")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => save(null)}
              disabled={update.isPending || current?.mode === "whole"}
            >
              {t("memory.sources.useWhole")}
            </Button>
          </div>
        </>
      ) : null}
      {update.isError ? (
        <Banner severity="actionError">
          {update.error instanceof ApiRequestError && update.error.status === 400
            ? update.error.message
            : apiErrorMessage(update.error)}
        </Banner>
      ) : null}
    </section>
  )
}
