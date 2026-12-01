import { useEffect, useRef, useState } from "react"
import { CopyIcon } from "../icons/icons"

export type CodeChipProps = {
  value: string
  copyLabel: string
  copiedLabel: string
  maxChars?: number
  className?: string
}

const COPIED_MS = 1500

export const CodeChip = ({
  value,
  copyLabel,
  copiedLabel,
  maxChars,
  className,
}: CodeChipProps) => {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )
  const display =
    maxChars !== undefined && value.length > maxChars ? `${value.slice(0, maxChars)}…` : value
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      return
    }
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setCopied(false)
    }, COPIED_MS)
  }
  const actionLabel = copied ? copiedLabel : copyLabel
  return (
    <span className={["p-codechip", className].filter(Boolean).join(" ")}>
      <code className="p-codechip__text" title={value}>
        {display}
      </code>
      <button
        type="button"
        className="p-codechip__copy"
        aria-label={actionLabel}
        title={actionLabel}
        onClick={() => {
          void copy()
        }}
      >
        <CopyIcon />
      </button>
    </span>
  )
}
