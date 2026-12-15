import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import type { CreateSkillInput, Skill, UpdateSkillInput } from "../../api/types"
import { Banner, Button, Input, Sheet, Textarea } from "../../ui/primitives"

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const TITLE_MAX = 200
const DESCRIPTION_MAX = 200
const BODY_MAX = 8192
const SOURCE_URL_MAX = 1000

type SkillFormSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  skill?: Skill
  onCreate: (input: CreateSkillInput) => Promise<void>
  onUpdate: (input: UpdateSkillInput) => Promise<void>
  error?: string
  pending?: boolean
}

type Errors = {
  slug?: string
  title?: string
  description?: string
  body?: string
  sourceUrl?: string
}

export const SkillFormSheet = ({
  open,
  onOpenChange,
  skill,
  onCreate,
  onUpdate,
  error,
  pending,
}: SkillFormSheetProps) => {
  const { t } = useTranslation()
  const [slug, setSlug] = useState("")
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [body, setBody] = useState("")
  const [sourceUrl, setSourceUrl] = useState("")
  const [errors, setErrors] = useState<Errors>({})
  const wasOpen = useRef(false)

  useEffect(() => {
    if (!open || wasOpen.current) {
      wasOpen.current = open
      return
    }
    setSlug(skill?.slug ?? "")
    setTitle(skill?.title ?? "")
    setDescription(skill?.description ?? "")
    setBody(skill?.body ?? "")
    setSourceUrl(skill?.sourceUrl ?? "")
    setErrors({})
    wasOpen.current = open
  }, [open, skill])

  const clearError = (key: keyof Errors) => {
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const validate = (): boolean => {
    const next: Errors = {}
    if (skill === undefined && !SLUG_PATTERN.test(slug.trim())) {
      next.slug = t("agents.form.slugInvalid")
    }
    const trimmedTitle = title.trim()
    if (trimmedTitle === "") next.title = t("agents.skills.titleRequired")
    else if (trimmedTitle.length > TITLE_MAX) next.title = t("agents.skills.titleTooLong")
    if (description.trim().length > DESCRIPTION_MAX) {
      next.description = t("agents.skills.descriptionTooLong")
    }
    if (body.length > BODY_MAX) next.body = t("agents.skills.bodyTooLong")
    const trimmedSource = sourceUrl.trim()
    if (trimmedSource.length > SOURCE_URL_MAX) {
      next.sourceUrl = t("agents.skills.sourceUrlTooLong")
    } else if (trimmedSource !== "") {
      let valid = false
      try {
        const parsed = new URL(trimmedSource)
        valid =
          parsed.protocol === "https:" &&
          parsed.hostname !== "" &&
          parsed.username === "" &&
          parsed.password === "" &&
          parsed.port === ""
      } catch {
        valid = false
      }
      if (!valid) next.sourceUrl = t("agents.skills.sourceUrlInvalid")
    }
    setErrors(next)
    return Object.values(next).every((value) => value === undefined)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!validate()) return
    const trimmedSource = sourceUrl.trim()
    const nextSourceUrl = trimmedSource === "" ? null : trimmedSource
    try {
      if (skill === undefined) {
        await onCreate({
          slug: slug.trim(),
          title: title.trim(),
          description: description.trim(),
          body,
          sourceUrl: nextSourceUrl,
        })
      } else {
        await onUpdate({
          title: title.trim(),
          description: description.trim(),
          body,
          sourceUrl: nextSourceUrl,
        })
      }
      onOpenChange(false)
    } catch {
      return
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        skill === undefined
          ? t("agents.skills.createTitle")
          : t("agents.skills.editTitle", { title: skill.title })
      }
      closeLabel={t("common.close")}
    >
      <form className="p-screen__section" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {error === undefined ? null : <Banner severity="actionError">{error}</Banner>}
        {skill === undefined ? (
          <Input
            label={t("agents.skills.slug")}
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value)
              clearError("slug")
            }}
            error={errors.slug}
            autoComplete="off"
          />
        ) : (
          <p className="p-screen__meta">
            {t("agents.skills.slug")}: {skill.slug}
          </p>
        )}
        <Input
          label={t("agents.skills.title")}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            clearError("title")
          }}
          error={errors.title}
        />
        <Textarea
          label={t("agents.skills.description")}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value)
            clearError("description")
          }}
          error={errors.description}
        />
        <Input
          label={t("agents.skills.sourceUrl")}
          value={sourceUrl}
          onChange={(event) => {
            setSourceUrl(event.target.value)
            clearError("sourceUrl")
          }}
          error={errors.sourceUrl}
          hint={t("agents.skills.sourceUrlHint")}
          type="url"
          autoComplete="off"
        />
        <Textarea
          label={t("agents.skills.body")}
          value={body}
          onChange={(event) => {
            setBody(event.target.value)
            clearError("body")
          }}
          error={errors.body}
        />
        <div className="p-screen__actions">
          <Button type="submit" loading={pending}>
            {t("agents.skills.save")}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
