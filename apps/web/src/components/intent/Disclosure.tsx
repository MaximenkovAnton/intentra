import { useState } from "react"
import type { ReactNode } from "react"

export const Disclosure = ({ title, children }: { title: ReactNode; children: ReactNode }) => {
  const [open, setOpen] = useState(false)

  return (
    <details className="p-intent-disclosure" open={open}>
      <summary
        onClick={(event) => {
          event.preventDefault()
          setOpen((current) => !current)
        }}
      >
        {title}
      </summary>
      {open ? children : null}
    </details>
  )
}
