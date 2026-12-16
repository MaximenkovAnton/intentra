import type { QueueRunner } from "@intentra/contracts"

export type RunnerSlots = {
  readonly active: number
  readonly free: number
  readonly reserved: number
}

export const runnerSlotsOf = (runner: QueueRunner): RunnerSlots => ({
  active: Math.max(0, runner.capacity - runner.free),
  free: Math.max(0, runner.free),
  reserved: runner.reserved,
})
