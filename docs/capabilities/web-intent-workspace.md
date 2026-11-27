# web-intent-workspace

status: planned
owner: pulse-intent-workspace

## What it is

The workspace around one intent: the seven tabs — overview/shell, spec, critic, plan, build
(diff summary and gates), memory and evidence — with the StageRail, progress and escalation
surfaces that the design system provides.

## Current state

`apps/web/src/pages/IntentShellPage.tsx` and the tab pages implement the seven tabs;
`src/router.tsx` registers `/intents/:id` with the `spec`, `critic`, `plan`, `build`, `memory`
and `evidence` children. The screens predate the Pulse primitives.

## Done when

`pulse-intent-workspace` rewrites the workspace on the design system (StageRail, WeekPulse,
primitives, mobile parity), and the row becomes `status: delivered` with the entry points and
tests that exist then.
