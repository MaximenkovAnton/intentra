import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { CheckIcon, ChevronDownIcon } from "../icons/icons"
import { useListboxDisclosure } from "./useListboxDisclosure"

export type ComboboxOption = {
  value: string
  label: string
}

export type ComboboxProps = {
  label: string
  options: readonly ComboboxOption[]
  value?: string
  onChange: (value: string) => void
  searchPlaceholder: string
  emptyText: string
  className?: string
}

export const Combobox = ({
  label,
  options,
  value,
  onChange,
  searchPlaceholder,
  emptyText,
  className,
}: ComboboxProps) => {
  const generatedId = useId()
  const listId = `${generatedId}-list`
  const labelId = `${generatedId}-label`
  const valueId = `${generatedId}-value`
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { open, setOpen, close } = useListboxDisclosure(rootRef, triggerRef)
  const selected = options.find((option) => option.value === value)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const filtered =
    normalizedQuery === ""
      ? options
      : options.filter(
          (option) =>
            option.label.toLocaleLowerCase().includes(normalizedQuery) ||
            option.value.toLocaleLowerCase().includes(normalizedQuery),
        )
  const active = filtered[activeIndex]

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const openList = () => {
    setQuery("")
    setActiveIndex(0)
    setOpen(true)
  }

  const commit = (index: number) => {
    const option = filtered[index]
    if (option === undefined) return
    onChange(option.value)
    close()
  }

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setActiveIndex((current) => Math.min(filtered.length - 1, current + 1))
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
        setActiveIndex(filtered.length - 1)
        break
      case "Enter":
        event.preventDefault()
        commit(activeIndex)
        break
      default:
        break
    }
  }

  return (
    <div className={["p-field", "p-combobox", className].filter(Boolean).join(" ")} ref={rootRef}>
      <span className="p-field__label" id={labelId}>
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        className="p-listbox__trigger p-combobox__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={`${labelId} ${valueId}`}
        onClick={() => {
          if (open) setOpen(false)
          else openList()
        }}
      >
        <span className="p-listbox__value" id={valueId}>
          {selected?.label ?? ""}
        </span>
        <ChevronDownIcon />
      </button>
      {open ? (
        <div className="p-listbox__menu p-combobox__menu">
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            className="p-combobox__search"
            aria-autocomplete="list"
            aria-expanded={true}
            aria-controls={listId}
            aria-label={label}
            aria-activedescendant={active === undefined ? undefined : `${listId}-${activeIndex}`}
            placeholder={searchPlaceholder}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleSearchKeyDown}
          />
          {filtered.length === 0 ? (
            <p className="p-combobox__empty" role="status">
              {emptyText}
            </p>
          ) : (
            <div id={listId} role="listbox" aria-label={label}>
              {filtered.map((option, index) => (
                <button
                  key={option.value}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  className="p-listbox__option p-combobox__option"
                  aria-selected={option.value === value}
                  data-active={index === activeIndex ? "true" : undefined}
                  onMouseDown={(event) => {
                    event.preventDefault()
                  }}
                  onClick={() => {
                    commit(index)
                  }}
                >
                  <span>{option.label}</span>
                  {option.value === value ? <CheckIcon /> : null}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
