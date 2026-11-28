import { createContext, useContext } from "react"
import type { ReactNode } from "react"
import type { EventStreamStatus } from "../../api/events"

const ShellStreamContext = createContext<EventStreamStatus>("connecting")

type ShellStreamProviderProps = {
  status: EventStreamStatus
  children: ReactNode
}

export const ShellStreamProvider = ({ status, children }: ShellStreamProviderProps) => (
  <ShellStreamContext.Provider value={status}>{children}</ShellStreamContext.Provider>
)

export const useShellStream = (): EventStreamStatus => useContext(ShellStreamContext)
