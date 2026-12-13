# Light theme handoff

The light theme uses a muted cool-gray canvas. No page or card uses pure white. The dark theme is unchanged.

## Final tokens

| Token | Value | Use |
|---|---|---|
| `bg` | `#E7EDF1` | Page canvas |
| `bg-el` | `#EEF3F6` | Shell, top bar, sidebar, rail |
| `surface` | `#F7F9FA` | Raised cards and rows |
| `surface-muted` | `#DEE6EC` | Secondary fills, segmented controls |
| `surface-hover` | `#D5E0E7` | Hover fill |
| `border` | `#C5D1DA` | Decorative dividers |
| `border-strong` | `#6F8492` | Control boundaries and focus separation |
| `text` | `#17232B` | Primary text |
| `text-muted` | `#465A68` | Secondary text |
| `text-faint` | `#526875` | Tertiary text, labels |
| `accent` | `#0C8F72` | Fills, selection, progress |
| `accent-strong` | `#0A6C55` | Text, links, active labels |
| `accent-ink` | `#04120E` | Dark-theme ink; not used for light primary actions |
| `info` | `#0B5F86` | Info |
| `memory` | `#5B3FBF` | Memory |
| `warning` | `#8A5200` | Warning |
| `danger` | `#A4261D` | Danger |
| `success` | `#0B6B4A` | Success |
| `focus` | `#0A6C55` | Focus ring |

`accent-tint` is `#0C8F7214`; `accent-tint-strong` is `#0C8F7224`; `row-hover` is `#0C16200A`; `code-bg` stays `#0C1620`.

## Contrast pairs

Ratios use the WCAG relative luminance formula. Text pairs target at least 4.5:1. UI pairs target at least 3:1.

| Pair | Surface | Ratio |
|---|---|---:|
| `text` | `surface` `#F7F9FA` | 15.16 |
| `text` | `bg` `#E7EDF1` | 13.56 |
| `text` | `surface-muted` `#DEE6EC` | 12.68 |
| `text` | `bg-el` `#EEF3F6` | 14.32 |
| `text-muted` | `surface` | 6.80 |
| `text-muted` | `bg` | 6.08 |
| `text-muted` | `surface-muted` | 5.69 |
| `text-faint` | `surface` | 5.53 |
| `text-faint` | `bg` | 4.95 |
| `text-faint` | `surface-muted` | 4.63 |
| `accent-strong` | `surface` | 6.05 |
| `accent-strong` | `bg` | 5.41 |
| `accent-strong` | `surface-muted` | 5.06 |
| `accent` fill | `surface` | 3.83 |
| `accent` fill | `bg` | 3.43 |
| `accent` fill | `surface-muted` | 3.21 |
| `surface` | `accent-strong` fill | 6.05 |
| `border-strong` | `surface` | 3.69 |
| `border-strong` | `bg` | 3.30 |
| `border-strong` | `surface-muted` | 3.09 |
| `info` | `surface` | 6.64 |
| `warning` | `surface` | 6.05 |
| `danger` | `surface` | 6.92 |
| `success` | `surface` | 6.18 |

The decorative `border` `#C5D1DA` has 1.47:1 against `surface`. It separates cards without carrying control state. Control boundaries use `border-strong`, which passes 3:1 on all three surfaces.

## Notes for the contract

- `accent` is a fill token. Text on light uses `accent-strong`.
- Light primary actions use `accent-strong` as the fill and `surface` as the label. The label ratio is 6.05:1. `accent-ink` remains a dark-theme token.
- The light theme keeps the same semantic colour roles as dark: danger, warning, info, success, memory.
- The dark tokens are unchanged.
