import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { CheckIcon, ChevronDownIcon } from "../icons/icons"

export type ListboxOption = {
  value: string
  label: string
}

export type ListboxProps = {
  label: string
  options: readonly ListboxOption[]
  value?: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  hint?: string
  error?: string
  className?: string
  id?: string
}

const isOpenKey = (key: string): boolean =>
  key === "Enter" || key === " " || key === "ArrowDown" || key === "ArrowUp"

export const Listbox = ({
  label,
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  hint,
  error,
  className,
  id,
}: ListboxProps) => {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const labelId = `${fieldId}-label`
  const valueId = `${fieldId}-value`
  const hintId = hint === undefined ? undefined : `${fieldId}-hint`
  const errorId = error === undefined ? undefined : `${fieldId}-error`
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selectedIndex = options.findIndex((option) => option.value === value)
  const selected = selectedIndex === -1 ? undefined : options[selectedIndex]

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node) !== true) setOpen(false)
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (rootRef.current?.contains(event.target as Node) !== true) return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    window.addEventListener("keydown", handleEscape, { capture: true })
    return () => {
      window.removeEventListener("keydown", handleEscape, { capture: true })
    }
  }, [open])

  useEffect(() => {
    if (!open || activeIndex < 0) return
    optionRefs.current[activeIndex]?.focus()
  }, [open, activeIndex])

  const openList = () => {
    if (disabled === true) return
    setActiveIndex(selectedIndex)
    setOpen(true)
  }

  const commit = (index: number) => {
    const option = options[index]
    if (option === undefined) return
    onValueChange(option.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (!isOpenKey(event.key)) return
      event.preventDefault()
      openList()
      return
    }
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setActiveIndex((current) => Math.min(options.length - 1, current + 1))
        break
      case "ArrowUp":
        event.preventDefault()
        setActiveIndex((current) => Math.max(0, current - 1))
        break
      case "Home":
        event.preventDefault()
        setActiveIndex(0)
        break
      case "End":
        event.preventDefault()
        setActiveIndex(options.length - 1)
        break
      case "Enter":
        event.preventDefault()
        commit(activeIndex)
        break
      case "Tab":
        setOpen(false)
        break
      default:
        break
    }
  }

  const describedBy = [error === undefined ? undefined : errorId, hint === undefined ? undefined : hintId]
    .filter((entry): entry is string => entry !== undefined)
    .join(" ")

  return (
    <div className={["p-field", className].filter(Boolean).join(" ")}>
      <span className="p-field__label" id={labelId}>
        {label}
      </span>
      <div className="p-listbox" ref={rootRef} onKeyDown={handleKeyDown}>
        <button
          ref={triggerRef}
          type="button"
          className="p-listbox__trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-describedby={describedBy === "" ? undefined : describedBy}
          aria-invalid={error === undefined ? undefined : true}
          disabled={disabled}
          onClick={() => {
            if (open) setOpen(false)
            else openList()
          }}
        >
          <span className="p-listbox__value" id={valueId}>
            {selected?.label ?? placeholder ?? ""}
          </span>
          <ChevronDownIcon />
        </button>
        {open ? (
          <div className="p-listbox__menu" role="listbox" aria-label={label}>
            {options.map((option, index) => (
              <button
                key={option.value}
                type="button"
                role="option"
                tabIndex={-1}
                ref={(element) => {
                  optionRefs.current[index] = element
                }}
                className="p-listbox__option"
                aria-selected={option.value === value}
                onClick={() => {
                  commit(index)
                }}
              >
                <span>{option.label}</span>
                {option.value === value ? <CheckIcon /> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {hint === undefined ? null : (
        <p className="p-field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p className="p-field__error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
