# Priority control: chip + menu (decision 2026-12-09)

The human chose the middle ground between a four-segment control and an icon-only control.

## Display

- **Intent header and create composer:** a compact chip with the current glyph and the word:
  `[chevron glyph] Высокий` plus a small chevron. Height 32 px (44 on phone), radius `{rounded.sm}`,
  `surface-muted` background, text-muted icon and text; hover/focus raises the text and shows a
  border. The word is always visible, so no Jira knowledge is required.
- **Work list rows:** icon-only, 16 px glyph with a 32 px desktop hit area and a 44 px hit area on
  touch; the tooltip and `aria-label` carry the word. The row stays dense; the icon opens the same
  menu.
- **Hover/focus tooltip:** "Приоритет: Обычный. Нажмите, чтобы изменить." The row variant says the
  same with the row's level.

## Menu

- One popover on desktop anchored to the chip or row icon; one bottom sheet on phone. Four options,
  each with glyph, label and a one-line consequence:
  - Срочный — "Вперёд всей очереди"
  - Высокий — "Раньше обычных"
  - Обычный — "В порядке очереди"
  - Низкий — "После обычных"
- The current option has a check and `menuitemradio` checked state. Hover/focus highlights; click
  changes the priority, closes the menu, returns focus to the chip/icon and announces
  "Приоритет: Высокий".
- Keyboard: `Enter`/`Space` opens; `↑/↓` moves; `Enter` selects; `Esc` closes and returns focus.
- The menu is not a Jira clone: the labels and consequences are the primary meaning; the glyph is a
  quick visual. Colour reinforces, never alone.

## Consequences for the contract and the mock

- Remove the four-segment `priority-control`; add `priority-chip` and `priority-menu` tokens:
  chip height 32/44, padding, gap, icon 16/20, menu width 260-320, option min-height 40/48.
- Update the composer meta row: scope chip, priority chip, create button. The chip is ~100 px, not a
  full row.
- Update the intent header: the priority chip sits next to the state/participants; no four-segment
  row.
- Update Work rows: icon-only priority button, tooltip, 44 px on phone.
- Update the docs: `DESIGN.md` priority tokens/components, `EXPERIENCE.md` priority behavior, A17
  assumptions, Do's/Don'ts, Mock Coverage; remove the "four segments" wording.
- The first version's space problem is solved; the icon-only version's comprehension problem is
  solved; the user does not need Jira experience.
