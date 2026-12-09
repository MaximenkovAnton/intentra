---
name: Intentra UI overhaul
status: draft
updated: 2026-12-09
---

2026-12-09 workspace delta: a workspace groups projects, runners and members; one intent spans one or more
projects; the assistant determines and confirms the scope; plan tasks, jobs and checks group per project.
The review round 2 adds Jira-like priority glyphs, the assistant-determined scope default, the bottom
workspace switcher, a softer light palette, and a Work-level specification for every non-Work surface.
The brand uses the ready assets; transitions and the layout audit are in the contract.

2026-12-09: full UX rethink. Work is the home; the intent is one screen with a conversation
timeline and a "Сейчас" aside; questions are answered in one batch; notifications are pointers that
resolve with the decision; the interactive lane has a reserved share. The Pulse visual identity is
kept. Terms are simplified.

Visual identity: `DESIGN.md`.
Experience: `EXPERIENCE.md`.
Mock: `mockups/ux-overhaul.html` (1440/1024/390, both themes, offline demo data; promoted to
`mockups/` when the contract is accepted).

The 2026-11-27 artifacts in this folder (`impl-spec.md`, `resolution-*.md`, `review-*.md`,
`validation-report.*`) describe the superseded Pulse contract and are kept as history only.

2026-12-09 final: three independent reviews (UX, WCAG 2.2 AA, feasibility) ran against the
contract and the mock. Their blocking findings are closed by decisions D1-D10 and by the mock
fixes (closed registration, the scope batch with toggleable project chips, the runner-row
notification target, the skip link and modal focus handling, the visible free-text answer,
contrast fixes). The screen test opens 163 cases in headless Chrome: 163 pass, 37 of 37 contrast
pairs pass, 405 of 405 catalog links exist. `HANDOFF.md` carries the ten-slice implementation
order; `mockups/screens.html` lists every screen; `mockups/tests/run.mjs` is the check.
