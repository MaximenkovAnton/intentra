import { act, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  ShellStreamProvider,
  useShellStream,
} from "../components/shell/ShellStreamContext"
import {
  RECONNECT_BASE_MS,
  RECONNECT_MAX_MS,
  useProjectEvents,
  useShellEvents,
  useUserEvents,
} from "./events"

type Listener = (event: MessageEvent<string>) => void

class FakeEventSource {
  static instances: FakeEventSource[] = []
  readonly url: string
  closed = false
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  private readonly listeners = new Map<string, Listener[]>()

  constructor(url: string) {
    this.url = url
    FakeEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const current = this.listeners.get(type) ?? []
    current.push(listener)
    this.listeners.set(type, current)
  }

  close(): void {
    this.closed = true
  }

  emit(type: string, data: unknown, lastEventId = ""): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data: JSON.stringify(data), lastEventId } as MessageEvent<string>)
    }
  }

  fireError(): void {
    this.onerror?.()
  }
}

const Hook = ({ projectKey }: { projectKey: string }) => {
  useProjectEvents(projectKey)
  return null
}

const wrap = (queryClient: QueryClient, projectKey = "alpha") => (
  <QueryClientProvider client={queryClient}>
    <Hook projectKey={projectKey} />
  </QueryClientProvider>
)

const createClient = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

describe("useProjectEvents", () => {
  beforeEach(() => {
    FakeEventSource.instances = []
    vi.stubGlobal("EventSource", FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("subscribes to the project scoped stream", () => {
    const queryClient = createClient()
    render(wrap(queryClient))
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events?project=alpha")
  })

  it("does not subscribe without a project", () => {
    render(wrap(createClient(), ""))
    expect(FakeEventSource.instances).toHaveLength(0)
  })

  it("invalidates the intent queries when an intent event arrives", () => {
    const queryClient = createClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    render(wrap(queryClient))
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected an EventSource")

    act(() => {
      source.emit("intent.updated", {
        id: "evt-1",
        type: "intent.updated",
        projectId: "p-1",
        at: "2026-01-01T00:00:00.000Z",
      })
    })

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["intents"] })
  })

  it.each(["intent.updated", "stage.updated", "job.updated", "runner.updated"] as const)(
    "invalidates the study queries when %s arrives",
    (type) => {
      const queryClient = createClient()
      const invalidate = vi.spyOn(queryClient, "invalidateQueries")
      render(wrap(queryClient))
      const source = FakeEventSource.instances[0]
      if (source === undefined) throw new Error("expected an EventSource")

      act(() => {
        source.emit(type, {
          id: `evt-${type}`,
          type,
          projectId: "p-1",
          at: "2026-01-01T00:00:00.000Z",
        })
      })

      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["study"] })
    },
  )
  it("invalidates the intent queries on the question batch events", () => {
    const queryClient = createClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    render(wrap(queryClient))
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected an EventSource")

    const frame = (type: string) => ({
      id: `evt-${type}`,
      type,
      projectId: null,
      at: "2026-01-01T00:00:00.000Z",
      data: {
        batchId: "00000000-0000-4000-8000-000000000000:1796947200000000000:1",
        questionIds: [],
        intentId: "00000000-0000-4000-8000-000000000001",
      },
    })

    const cases = [
      { type: "question.batch_created", keys: [["intents"], ["today"], ["work"]] },
      {
        type: "question.batch_answered",
        keys: [["intents"], ["today"], ["notifications"], ["work"]],
      },
    ] as const

    for (const { type, keys } of cases) {
      invalidate.mockClear()
      act(() => {
        source.emit(type, frame(type))
      })
      expect(
        invalidate.mock.calls.map(([options]) => options?.queryKey),
        `${type} invalidates exactly ${keys.map((key) => key.join("/")).join(", ")}`,
      ).toEqual(keys)
    }
  })

  it("invalidates runners when a runner event arrives", () => {
    const queryClient = createClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    render(wrap(queryClient))
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected an EventSource")

    act(() => {
      source.emit("runner.updated", {
        id: "evt-2",
        type: "runner.updated",
        projectId: "p-1",
        at: "2026-01-01T00:00:00.000Z",
      })
    })

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["runners"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["work"] })
  })

  it("refreshes shell counters when the queue changes", () => {
    const queryClient = createClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    render(wrap(queryClient))
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected an EventSource")

    act(() => {
      source.emit("queue.updated", {
        id: "evt-queue",
        type: "queue.updated",
        projectId: "p-1",
        at: "2026-01-01T00:00:00.000Z",
      })
    })

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["runners"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["work"] })
  })

  it("reconnects with the last event id after an error", () => {
    vi.useFakeTimers()
    render(wrap(createClient()))
    const first = FakeEventSource.instances[0]
    if (first === undefined) throw new Error("expected an EventSource")

    act(() => {
      first.emit(
        "job.updated",
        { id: "evt-3", type: "job.updated", projectId: "p-1", at: "2026-01-01T00:00:00.000Z" },
        "evt-3",
      )
    })
    act(() => {
      first.fireError()
    })
    expect(FakeEventSource.instances).toHaveLength(1)

    act(() => {
      vi.advanceTimersByTime(RECONNECT_BASE_MS)
    })

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1]?.url).toBe("/api/events?project=alpha&lastEventId=evt-3")
  })

  it("closes the stream on unmount", () => {
    const queryClient = createClient()
    const view = render(wrap(queryClient))
    const source = FakeEventSource.instances[0]
    view.unmount()
    expect(source?.closed).toBe(true)
  })
})

describe("useUserEvents", () => {
  beforeEach(() => {
    FakeEventSource.instances = []
    vi.stubGlobal("EventSource", FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("reconnects the user stream with the last event id", () => {
    vi.useFakeTimers()
    const UserHook = () => {
      useUserEvents()
      return null
    }
    render(
      <QueryClientProvider client={createClient()}>
        <UserHook />
      </QueryClientProvider>,
    )
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events")

    const first = FakeEventSource.instances[0]
    if (first === undefined) throw new Error("expected an EventSource")
    act(() => {
      first.emit(
        "intent.updated",
        { id: "evt-4", type: "intent.updated", projectId: "p-1", at: "2026-01-01T00:00:00.000Z" },
        "evt-4",
      )
    })
    act(() => {
      first.fireError()
    })
    act(() => {
      vi.advanceTimersByTime(RECONNECT_BASE_MS)
    })

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1]?.url).toBe("/api/events?lastEventId=evt-4")
    expect(FakeEventSource.instances[1]?.url).not.toContain("project=")
  })

  it("caps the reconnect backoff at RECONNECT_MAX_MS", () => {
    vi.useFakeTimers()
    const UserHook = () => {
      useUserEvents()
      return null
    }
    render(
      <QueryClientProvider client={createClient()}>
        <UserHook />
      </QueryClientProvider>,
    )

    for (const delay of [
      RECONNECT_BASE_MS,
      RECONNECT_BASE_MS * 2,
      RECONNECT_BASE_MS * 4,
      RECONNECT_BASE_MS * 8,
      RECONNECT_BASE_MS * 16,
      RECONNECT_MAX_MS,
      RECONNECT_MAX_MS,
    ]) {
      const latest = FakeEventSource.instances[FakeEventSource.instances.length - 1]
      if (latest === undefined) throw new Error("expected an EventSource")
      act(() => {
        latest.fireError()
      })
      const before = FakeEventSource.instances.length
      act(() => {
        vi.advanceTimersByTime(delay - 1)
      })
      expect(FakeEventSource.instances, `reconnects before ${delay} ms`).toHaveLength(before)
      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(FakeEventSource.instances, `reconnects at ${delay} ms`).toHaveLength(before + 1)
    }
    expect(RECONNECT_MAX_MS).toBe(30_000)
  })
})

const shellFrame = (type: string) => ({
  id: `evt-${type}`,
  type,
  projectId: null,
  at: "2026-01-01T00:00:00.000Z",
  data: {
    notificationId: "00000000-0000-4000-8000-000000000021",
    kind: "escalation",
    title: "Alpha rollout",
    unreadCount: 1,
    intentId: null,
    runnerId: null,
  },
})

describe("useShellEvents", () => {
  beforeEach(() => {
    FakeEventSource.instances = []
    vi.stubGlobal("EventSource", FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("invalidates the notifications query on notification and state-changing frames", () => {
    const queryClient = createClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const ShellHook = () => {
      useShellEvents()
      return null
    }
    render(
      <QueryClientProvider client={queryClient}>
        <ShellHook />
      </QueryClientProvider>,
    )
    expect(FakeEventSource.instances[0]?.url).toBe("/api/events")
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected the user EventSource")

    const stateChanging = [
      "question.batch_answered",
      "intent.updated",
      "job.updated",
      "stage.updated",
    ]
    const notificationTypes = ["notification.created", "notification.read"]
    for (const type of [...notificationTypes, ...stateChanging]) {
      invalidate.mockClear()
      act(() => {
        source.emit(type, shellFrame(type))
      })
      expect(invalidate, `${type} invalidates notifications`).toHaveBeenCalledWith({
        queryKey: ["notifications"],
      })
      if (stateChanging.includes(type)) {
        expect(invalidate, `${type} keeps intents`).toHaveBeenCalledWith({
          queryKey: ["intents"],
        })
        expect(invalidate, `${type} keeps today`).toHaveBeenCalledWith({
          queryKey: ["today"],
        })
      }
    }
  })

  it("pages consume the shell stream status", () => {
    const Page = () => {
      const status = useShellStream()
      return <p>{`stream:${status}`}</p>
    }
    const ShellHarness = () => {
      const status = useShellEvents()
      return (
        <ShellStreamProvider status={status}>
          <Page />
        </ShellStreamProvider>
      )
    }
    render(
      <QueryClientProvider client={createClient()}>
        <ShellHarness />
      </QueryClientProvider>,
    )

    expect(screen.getByText("stream:connecting")).toBeInTheDocument()
    const source = FakeEventSource.instances[0]
    if (source === undefined) throw new Error("expected the user EventSource")

    act(() => {
      source.onopen?.()
    })
    expect(screen.getByText("stream:open")).toBeInTheDocument()

    act(() => {
      source.fireError()
    })
    expect(screen.getByText("stream:error")).toBeInTheDocument()
  })
})
