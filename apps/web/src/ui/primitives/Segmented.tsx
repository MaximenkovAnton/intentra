import { useRef } from "react"
import type { KeyboardEvent } from "react"

export type SegmentedOption = {
  value: string
  label: string
  count?: number
}

export type SegmentedProps = {
  label: string
  options: readonly SegmentedOption[]
  value: string
  onChange: (value: string) => void
}

export const Segmented = ({ label, options, value, onChange }: SegmentedProps) => {
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])

  const selectAt = (index: number) => {
    const option = options[index]
    if (option === undefined) return
    onChange(option.value)
    optionRefs.current[index]?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = optionRefs.current.findIndex(
      (element) => element !== null && element === document.activeElement,
    )
    if (currentIndex === -1) return
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        event.preventDefault()
        selectAt(Math.min(options.length - 1, currentIndex + 1))
        break
      case "ArrowLeft":
      case "ArrowUp":
        event.preventDefault()
        selectAt(Math.max(0, currentIndex - 1))
        break
      case "Home":
        event.preventDefault()
        selectAt(0)
        break
      case "End":
        event.preventDefault()
        selectAt(options.length - 1)
        break
      default:
        break
    }
  }

  return (
    <div className="p-segmented" role="group" aria-label={label} onKeyDown={handleKeyDown}>
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(element) => {
            optionRefs.current[index] = element
          }}
          type="button"
          className="p-segmented__item"
          aria-pressed={option.value === value}
          onClick={() => {
            onChange(option.value)
          }}
        >
          {option.label}
          {option.count === undefined ? null : (
            <span className="p-segmented__count">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}
