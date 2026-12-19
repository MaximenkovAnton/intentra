---
name: Intentra Pulse
description: 'The Intentra visual contract: a calm living control room in graphite and electric mint. A workspace groups projects, runners and members; an intent spans one or more projects. Dark theme is the default; light is an equal mode. Behaviour lives in EXPERIENCE.md.'
status: final
updated: '2026-12-09'
sources:
  - .working/target-model.md
  - .working/workspace-model-delta.md
  - .working/review-round-2.md
  - .working/light-theme.md
  - .working/priority-chip.md
  - .memlog.md
  - .working/current-state-audit.md
  - .working/patterns-research.md
  - mockups/ux-overhaul.html
  - mockups/screens.html
  - mockups/tests/run.mjs
  # Prior Pulse contract (2026-11-27); both files are rewritten in place.
  - EXPERIENCE.md
  - DESIGN.md
  - ../../../docs/development/web-ui.md
  - ../../../docs/capabilities/index.md
  - ../../../docs/capabilities/web-*.md
  - ../../../docs/architecture/overview.md
  - ../../../AGENTS.md
colors:
  # Base values are the light theme; a -dark twin replaces them in the dark theme.
  bg: '#E7EDF1'
  bg-dark: '#05070A'
  bg-elevated: '#EEF3F6'
  bg-elevated-dark: '#090D12'
  surface: '#F7F9FA'
  surface-dark: '#0E131A'
  surface-muted: '#DEE6EC'
  surface-muted-dark: '#141B24'
  surface-hover: '#D5E0E7'
  # Dark hover keeps the unchanged dark hover equivalent; the dark theme is otherwise unchanged.
  surface-hover-dark: '#1A2026'
  surface-glass: '#F7F9FAB8'
  surface-glass-dark: '#FFFFFF0D'
  border: '#C5D1DA'
  border-dark: '#FFFFFF17'
  border-strong: '#6F8492'
  border-strong-dark: '#FFFFFF5C'
  text: '#17232B'
  text-dark: '#E8EEF5'
  text-muted: '#465A68'
  text-muted-dark: '#A6B3C2'
  text-faint: '#526875'
  text-faint-dark: '#7C8B9C'
  accent: '#0C8F72'
  accent-dark: '#4FF0C2'
  accent-strong: '#0A6C55'
  accent-strong-dark: '#1FCBA0'
  accent-contrast: '#04120E'
  info: '#0B5F86'
  info-dark: '#56D8F2'
  memory: '#5B3FBF'
  memory-dark: '#A995FF'
  warning: '#8A5200'
  warning-dark: '#F2B35E'
  danger: '#A4261D'
  danger-dark: '#FF7C90'
  success: '#0B6B4A'
  success-dark: '#4FF0C2'
  focus: '#0A6C55'
  focus-dark: '#4FF0C2'
  overlay: '#0C16208C'
  overlay-dark: '#000000A6'
typography:
  font-sans:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    note: 'Hosted locally; no font network request.'
  font-mono:
    fontFamily: '"JetBrains Mono", ui-monospace, monospace'
    note: 'Hosted locally; tabular numerals for numbers, ids, branches and timers.'
  display: {fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontSize: '48px', fontWeight: '700', lineHeight: '1.05', letterSpacing: '-0.03em'}
  h1: {fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontSize: '32px', fontWeight: '600', lineHeight: '1.15', letterSpacing: '-0.025em'}
  h2: {fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontSize: '24px', fontWeight: '600', lineHeight: '1.25', letterSpacing: '-0.02em'}
  h3: {fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontSize: '18px', fontWeight: '600', lineHeight: '1.35', letterSpacing: '-0.01em'}
  body: {fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontSize: '15px', fontWeight: '400', lineHeight: '1.55', letterSpacing: '0'}
  body-sm: {fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontSize: '13px', fontWeight: '400', lineHeight: '1.5', letterSpacing: '0'}
  label: {fontFamily: '"JetBrains Mono", ui-monospace, monospace', fontSize: '11px', fontWeight: '600', lineHeight: '1.3', letterSpacing: '0.04em'}
  mono-sm: {fontFamily: '"JetBrains Mono", ui-monospace, monospace', fontSize: '12px', fontWeight: '400', lineHeight: '1.4', letterSpacing: '0'}
rounded:
  xs: '6px'
  sm: '10px'
  md: '14px'
  lg: '18px'
  xl: '24px'
  full: '999px'
spacing:
  '1': '4px'
  '2': '8px'
  '3': '12px'
  '4': '16px'
  '5': '24px'
  '6': '32px'
  '7': '48px'
  '8': '64px'
  page-gutter-desktop: '40px'
  page-gutter-tablet: '24px'
  page-gutter-mobile: '16px'
  sidebar-width: '240px'
  rail-width: '72px'
  aside-width: '360px'
  workspace-switcher-width: '360px'
  top-bar-height: '56px'
  back-row-height: '56px'
  bottom-bar-height: '64px'
  bottom-bar-height-safe: '84px'
  bottom-bar-safe-inset: '20px'
  sticky-action-height: '52px'
  panel-width: '760px'
  dialog-sm: '400px'
  dialog-md: '560px'
  sheet-max-width: '560px'
  touch-target: '44px'
  content-max-width: '1200px'
components:
  elevation: {
    shadow-1: "0 1px 2px rgba(12,22,32,.06), 0 8px 24px -18px rgba(12,22,32,.28)",
    shadow-1-dark: "inset 0 1px 0 rgba(255,255,255,.04), 0 24px 48px -44px rgba(0,0,0,.9)",
    shadow-2: "0 2px 4px rgba(12,22,32,.08), 0 24px 64px -24px rgba(12,22,32,.35)",
    shadow-2-dark: "0 40px 120px -32px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06)",
    glow-live: "0 0 40px -24px rgba(14,159,126,.35)", glow-live-dark: "0 0 60px -30px rgba(79,240,194,.45)", glass-blur: "14px",
    glass-saturate: "1.1"}
  motion: {
    duration-fast: "120ms", duration-base: "200ms", duration-slow: "320ms", duration-route: "160ms", duration-shimmer: "2400ms",
    duration-pulse-live: "3100ms", duration-pulse-wait: "3600ms", duration-pulse-memory: "3800ms", duration-orb: "4400ms",
    easing-standard: "cubic-bezier(.2,.7,.3,1)", easing-emphasized: "cubic-bezier(.16,1,.3,1)", easing-linear: "linear",
    reduced-motion: "0.001ms"}
  logo: {
    lockup-dark: "brand/intentra-lockup-dark.png", lockup-light: "brand/intentra-lockup-light.png",
    mark-dark: "brand/intentra-mark-dark.png", mark-light: "brand/intentra-mark-light.png", lockup-width: "214px",
    lockup-height: "54px", lockup-width-sm: "160px", lockup-height-sm: "40px", mark-size: "32px", mark-size-sm: "28px",
    alt: "Intentra", raster: "2x source; display at half; no recolor"}
  orb: {
    size-xs: "18px", size: "26px", size-md: "32px", core: "{colors.accent}", ring: "{colors.accent}",
    glow: "{components.elevation.glow-live}", pulse: "{components.motion.duration-orb}", reduced-motion: "static ring, no pulse"}
  nav-item: {
    height: "40px", padding-x: "{spacing.3}", gap: "{spacing.2}", radius: "{rounded.sm}", icon: "18px",
    label: "{typography.body-sm.fontSize}", foreground: "{colors.text-muted}",
    hover-background: "color-mix(in srgb, {colors.text} 5%, transparent)", active-background: "{colors.surface-muted}",
    active-foreground: "{colors.text}", active-icon: "{colors.accent-strong}", active-bar: "2px solid {colors.accent-strong}",
    counter-height: "{components.badge.count-height}", counter-background: "{components.badge.count-background}",
    counter-foreground: "{components.badge.count-foreground}", counter-font: "{components.badge.count-font}", rail-size: "48px",
    bottom-slot-min: "64px", motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  breadcrumbs: {
    height: "32px", gap: "{spacing.1}", font: "{typography.body-sm.fontSize}", color: "{colors.text-muted}",
    current-color: "{colors.text}", separator: "{colors.text-faint}"}
  workspace-switcher: {
    placement: "sidebar bottom ≥1200; rail bottom 768–1199; phone top bar",
    width: "{spacing.workspace-switcher-width}", trigger-height: "44px", search-height: "40px", row-height: "48px",
    padding: "{spacing.2}", radius: "{rounded.md}", background: "{colors.surface}", border: "1px solid {colors.border}",
    avatar: "24px", name: "{typography.body.fontSize}", meta: "{typography.body-sm.fontSize}",
    meta-color: "{colors.text-muted}",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  project-chip: {
    height: "24px", padding-x: "{spacing.2}", radius: "{rounded.full}", background: "{colors.surface-muted}",
    border: "1px solid {colors.border}", font: "{typography.body-sm.fontSize}", color: "{colors.text-muted}",
    touch-height: "{spacing.touch-target}", gap: "{spacing.1}"}
  page-header: {
    gap: "{spacing.2}", eyebrow: "{typography.label.fontSize}", title: "{typography.h1.fontSize}",
    purpose: "{typography.body.fontSize}", purpose-color: "{colors.text-muted}",
    actions-gap: "{spacing.2}", mobile-wrap: "wrap", border-bottom: "1px solid {colors.border}",
    padding-bottom: "{spacing.4}"}
  settings-nav: {
    width: "180px", item-height: "40px", item-padding-x: "{spacing.3}", item-radius: "{rounded.sm}",
    item-font: "{typography.body-sm.fontSize}", active-background: "{colors.surface-muted}",
    active-color: "{colors.text}", mobile: "segmented row under the header"}
  danger-zone: {
    border: "1px solid {colors.danger}", background: "color-mix(in srgb, {colors.danger} 6%, {colors.surface})",
    radius: "{rounded.lg}", padding: "{spacing.5}", title: "{typography.h3.fontSize}",
    text: "{typography.body-sm.fontSize}", text-color: "{colors.text-muted}"}
  button-primary: {
    background: "{colors.accent}", foreground: "{colors.accent-contrast}", border: "1px solid #FFFFFF38",
    light-background: "{colors.accent-strong}", light-foreground: "{colors.surface}", light-border: "{colors.accent-strong}",
    inner-highlight: "inset 0 1px 0 #FFFFFF59", radius: "{rounded.sm}", radius-lg: "{rounded.md}", height-sm: "32px",
    height: "40px", height-mobile: "44px", height-lg-mobile: "52px", padding-x: "18px",
    font-size: "{typography.body-sm.fontSize}", font-weight: "600", gap: "{spacing.2}", hover-filter: "brightness(1.06)",
    active-filter: "brightness(.98)", disabled-opacity: ".45", focus: "2px solid {colors.focus}", focus-offset: "2px",
    loading: "14px arc in currentColor, 700ms linear, label stays visible",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  button-secondary: {
    inherits: "button-primary", background: "{colors.surface-muted}", foreground: "{colors.text}",
    border: "1px solid {colors.border-strong}",
    hover-background: "color-mix(in srgb, {colors.text} 6%, {colors.surface-muted})", padding-x: "16px"}
  button-ghost: {
    inherits: "button-primary", background: "transparent", foreground: "{colors.text}", border: "1px solid transparent",
    hover-background: "{colors.surface-muted}", padding-x: "16px"}
  button-danger: {
    inherits: "button-primary", background: "{colors.danger}", foreground: "{colors.bg}", padding-x: "16px"}
  button-memory: {
    inherits: "button-primary", background: "{colors.memory}", foreground: "{colors.bg}", padding-x: "16px"}
  card: {
    background: "{colors.surface}", border: "1px solid {colors.border}", radius: "{rounded.lg}", padding-mobile: "{spacing.4}",
    padding: "{spacing.5}", shadow: "{components.elevation.shadow-1}",
    hover-border: "color-mix(in srgb, {colors.accent} 24%, {colors.border})",
    warning-tint: "linear-gradient(135deg, color-mix(in srgb, {colors.warning} 8%, {colors.surface}), {colors.surface})",
    live-tint: "linear-gradient(180deg, color-mix(in srgb, {colors.accent} 8%, {colors.surface}), {colors.surface})"}
  timeline-card: {
    inherits: "card", radius-mobile: "{rounded.md}", gap: "{spacing.3}", statement: "{typography.body.fontSize}",
    system-collapsed: "40px", system-background: "{colors.surface-muted}", divider: "1px solid {colors.border}"}
  project-group: {
    header-height: "40px", header-font: "{typography.label.fontSize}", header-color: "{colors.text-faint}",
    gap: "{spacing.3}", divider: "1px solid {colors.border}", indent: "{spacing.4}"}
  panel-glass: {
    background: "{colors.surface-glass}", blur: "{components.elevation.glass-blur}",
    saturate: "{components.elevation.glass-saturate}", border: "1px solid {colors.border}", radius: "{rounded.md}",
    fallback: "{colors.surface}"}
  badge: {
    radius: "{rounded.full}", font: "{typography.label.fontSize}", count-height: "16px", count-min-width: "16px",
    count-padding-x: "5px", count-background: "{colors.warning}", count-foreground: "{colors.bg}",
    count-font: "{typography.mono-sm.fontSize}", count-cap: "99+"}
  status-dot: {
    size-sm: "5px", size: "6px", size-lg: "8px", live: "{colors.accent}", live-on-muted: "{colors.accent-strong}",
    wait: "{colors.warning}", memory: "{colors.memory}", info: "{colors.info}", success: "{colors.success}",
    danger: "{colors.danger}", idle: "{colors.text-faint}", pulse-live: "{components.motion.duration-pulse-live}",
    pulse-wait: "{components.motion.duration-pulse-wait}", reduced-motion: "static dot, no halo"}
  segmented: {
    height: "36px", height-mobile: "44px", padding: "3px", gap: "2px", radius: "{rounded.sm}",
    background: "{colors.surface-muted}", border: "1px solid {colors.border}", item-radius: "{rounded.xs}",
    item-padding-x: "{spacing.3}", item-font: "{typography.body-sm.fontSize}", item-color: "{colors.text-muted}",
    active-background: "{colors.surface}", active-color: "{colors.text}", active-ring: "0 0 0 1px {colors.border-strong}",
    count-font: "{typography.mono-sm.fontSize}",
    scroll-mask: "linear-gradient(90deg, transparent, #000 12px, #000 calc(100% - 12px), transparent)"}
  priority-icon: {
    size: "16px", stroke: "2px", cap: "round",
    urgent-glyph: "double chevron up", high-glyph: "single chevron up",
    normal-glyph: "equals: two horizontal lines", low-glyph: "single chevron down",
    urgent-colour: "{colors.danger}", high-colour: "{colors.warning}",
    normal-colour: "{colors.text-muted}", low-colour: "{colors.text-faint}",
    hit-size: "32px", hit-size-mobile: "{spacing.touch-target}", glyph: "shape encodes the level; colour reinforces it"}
  priority-chip: {
    height: "32px", height-mobile: "44px", padding-x: "{spacing.2}", gap: "{spacing.1}",
    radius: "{rounded.sm}", background: "{colors.surface-muted}", border: "1px solid transparent",
    hover-background: "color-mix(in srgb, {colors.text} 5%, {colors.surface-muted})",
    hover-border: "1px solid {colors.border-strong}", foreground: "{colors.text-muted}",
    hover-foreground: "{colors.text}", label: "{typography.body-sm.fontSize}", label-weight: "600",
    icon: "{components.priority-icon.size}", chevron: "12px",
    focus: "2px solid {colors.focus}", focus-offset: "2px",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  priority-menu: {
    width: "280px", radius: "{rounded.md}", background: "{colors.surface}", border: "1px solid {colors.border}",
    shadow: "{components.elevation.shadow-2}", padding: "4px", option-min-height: "40px",
    option-min-height-mobile: "48px", option-padding-x: "{spacing.3}", option-radius: "{rounded.sm}",
    option-gap: "{spacing.2}", glyph: "{components.priority-icon.size}", label: "{typography.body-sm.fontSize}",
    label-weight: "600", consequence: "{typography.body-sm.fontSize}", consequence-color: "{colors.text-muted}",
    check: "16px", checked-background: "color-mix(in srgb, {colors.accent} 8%, {colors.surface})",
    mobile: "bottom sheet", motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  input: {
    height: "40px", height-mobile: "44px", padding-x: "12px", background: "{colors.bg-elevated}",
    border: "1px solid {colors.border-strong}", radius: "{rounded.sm}", text: "{typography.body.fontSize}",
    placeholder: "{colors.text-faint}", label: "{typography.label.fontSize}", helper: "{typography.body-sm.fontSize}",
    helper-color: "{colors.text-muted}", error: "{colors.danger}", focus: "2px solid {colors.focus}", focus-offset: "2px",
    disabled-opacity: ".45", disabled-background: "{colors.surface-muted}",
    motion: "{components.motion.duration-fast} {components.motion.easing-standard}"}
  textarea: {
    min-height: "96px", height-mobile: "120px", padding: "12px", background: "{colors.bg-elevated}",
    border: "1px solid {colors.border-strong}", radius: "{rounded.sm}", text: "{typography.body.fontSize}", resize: "vertical",
    focus: "2px solid {colors.focus}"}
  select: {
    height: "40px", height-mobile: "44px", padding-x: "12px", background: "{colors.bg-elevated}",
    border: "1px solid {colors.border-strong}", radius: "{rounded.sm}", chevron: "12px", focus: "2px solid {colors.focus}",
    disabled-opacity: ".45"}
  combobox: {
    inherits: "input", list-max-height: "280px", row-height: "44px", empty: "Ничего не нашлось. Попробуйте другое название."}
  switch: {
    width: "44px", height: "24px", knob: "18px", track-off: "{colors.surface-muted}",
    track-off-border: "1px solid {colors.border-strong}", track-on: "{colors.accent-strong}",
    track-on-border: "1px solid {colors.accent-strong}", knob-off: "{colors.text}", knob-on: "{colors.accent-contrast}",
    hit-size: "44px", focus: "2px solid {colors.focus}",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  checkbox: {
    size: "20px", hit-size: "24px", hit-size-mobile: "44px", radius: "{rounded.xs}", border: "1px solid {colors.border-strong}",
    checked-background: "{colors.accent-strong}", checked-foreground: "{colors.accent-contrast}",
    focus: "2px solid {colors.focus}", focus-offset: "2px"}
  radio: {
    size: "20px", hit-size: "24px", hit-size-mobile: "44px", border: "1px solid {colors.border-strong}",
    checked-border: "2px solid {colors.accent-strong}", checked-dot: "10px {colors.accent-strong}", focus: "2px solid {colors.focus}",
    focus-offset: "2px"}
  menu: {
    min-width: "200px", max-width: "320px", padding: "4px", radius: "{rounded.md}", background: "{colors.surface}",
    border: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}", item-height: "40px", item-radius: "{rounded.sm}",
    item-hover: "{colors.surface-muted}", danger-foreground: "{colors.danger}", trigger-size: "44px",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  tooltip: {
    max-width: "280px", padding: "6px 10px", radius: "{rounded.xs}", background: "{colors.text}", foreground: "{colors.bg}",
    font: "{typography.body-sm.fontSize}", delay-show: "300ms", delay-hide: "100ms", offset: "8px",
    motion: "{components.motion.duration-fast} {components.motion.easing-standard}"}
  popover: {
    min-width: "240px", max-width: "360px", padding: "{spacing.4}", radius: "{rounded.lg}", background: "{colors.surface}",
    border: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}", offset: "8px",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  avatar: {
    size-xs: "24px", size-sm: "32px", size: "40px", radius: "{rounded.full}", background: "{colors.surface-muted}",
    foreground: "{colors.text-muted}", border: "1px solid {colors.border}", project-radius: "{rounded.sm}",
    font: "{typography.label.fontSize}"}
  banner: {
    padding: "12px 16px", radius: "{rounded.md}", background: "{colors.surface}", foreground: "{colors.text}",
    info-border: "1px solid {colors.info}", info-background: "color-mix(in srgb, {colors.info} 8%, {colors.surface})",
    warning-border: "1px solid {colors.warning}", warning-background: "color-mix(in srgb, {colors.warning} 8%, {colors.surface})",
    danger-border: "1px solid {colors.danger}", danger-background: "color-mix(in srgb, {colors.danger} 8%, {colors.surface})",
    success-border: "1px solid {colors.success}", success-background: "color-mix(in srgb, {colors.success} 8%, {colors.surface})",
    icon: "20px", action-height: "44px", dismiss-size: "44px",
    motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  sheet: {
    placement: "side ≥768, bottom <768", max-width: "{spacing.sheet-max-width}", side-width: "480px", close-size: "44px",
    radius-top: "{rounded.xl}", background: "{colors.surface}", border: "1px solid {colors.border}",
    shadow: "{components.elevation.shadow-2}", scrim: "{colors.overlay}", padding: "{spacing.4}", handle: "36px × 4px",
    enter: "{components.motion.duration-slow} {components.motion.easing-emphasized}",
    exit: "{components.motion.duration-base} {components.motion.easing-standard}", reduced-motion: "instant, no translate"}
  dialog: {
    max-width: "{spacing.dialog-md}", max-width-sm: "{spacing.dialog-sm}", close-size: "44px", radius: "{rounded.lg}",
    background: "{colors.surface}", border: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}",
    scrim: "{colors.overlay}", padding: "{spacing.5}",
    enter: "{components.motion.duration-slow} {components.motion.easing-emphasized}",
    exit: "{components.motion.duration-fast} {components.motion.easing-standard}", reduced-motion: "instant, no scale"}
  toast: {
    max-width: "400px", close-size: "44px", radius: "{rounded.md}", background: "{colors.surface}",
    border: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}", padding: "12px 14px",
    enter: "{components.motion.duration-base} {components.motion.easing-standard}",
    exit: "{components.motion.duration-fast} {components.motion.easing-standard}", duration: "4000ms", action-duration: "persistent",
    error-duration: "persistent", role-success-info: "status", role-error: "alert", max-stack: "3",
    note: "Auto-dismiss only for user-initiated success/info without an action; arrival toasts for background events are banned."}
  skeleton: {
    background: "{colors.surface-muted}", border: "1px solid {colors.border-strong}", forced-colors: "1px solid CanvasText",
    radius: "{rounded.xs}", shimmer: "{components.motion.duration-shimmer} linear infinite",
    reduce: "static surface-muted + border-strong, no shimmer", text-height: "12px", row-height: "56px"}
  empty-state: {
    max-width: "420px", padding: "{spacing.5}", gap: "{spacing.4}", orb: "40px", title: "{typography.h3.fontSize}",
    body: "{typography.body.fontSize}", body-color: "{colors.text-muted}", action-height: "40px", action-height-mobile: "44px",
    motion: "none"}
  list-row: {
    min-height: "56px", padding: "12px 16px", gap: "12px", action-size: "44px", stretched-link: "::after inset 0, z-index 1",
    radius: "{rounded.md}", hover: "{colors.surface-muted}", divider: "1px solid {colors.border}",
    title: "{typography.body.fontSize}", meta: "{typography.body-sm.fontSize}", meta-color: "{colors.text-muted}", chevron: "16px",
    motion: "{components.motion.duration-fast} {components.motion.easing-standard}"}
  data-table: {
    row-activation: "none", action-size: "44px", row-height: "48px", header-height: "40px", cell-padding: "12px 16px",
    header-font: "{typography.label.fontSize}", header-color: "{colors.text-faint}", border: "1px solid {colors.border}",
    hover: "{colors.surface-muted}", numeric-font: "{typography.mono-sm.fontSize}", breakpoint-card: "767px",
    card-padding: "{spacing.4}", card-gap: "{spacing.2}", card-label: "{typography.label.fontSize}",
    card-label-color: "{colors.text-faint}"}
  command-palette: {
    width: "640px", top: "15vh", max-height: "70vh", radius: "{rounded.lg}", background: "{colors.surface}",
    border: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}", scrim: "{colors.overlay}",
    input-height: "48px", row-height: "44px", active-background: "color-mix(in srgb, {colors.accent} 8%, {colors.surface})",
    active-bar: "2px solid {colors.accent-strong}", mobile: "full-screen search sheet, 100dvh"}
  notification-bell: {
    size: "40px", size-mobile: "44px", icon: "18px", icon-mobile: "20px", radius: "{rounded.sm}",
    foreground: "{colors.text-muted}", hover-background: "{colors.surface-muted}",
    badge-height: "{components.badge.count-height}", badge-background: "{components.badge.count-background}",
    badge-foreground: "{components.badge.count-foreground}", badge-font: "{components.badge.count-font}",
    popover-width: "360px", motion: "{components.motion.duration-base} {components.motion.easing-standard}"}
  composer: {
    background: "{colors.surface}", border: "1px solid {colors.border}", radius: "{rounded.lg}", padding: "{spacing.4}",
    padding-mobile: "12px 14px", label: "{typography.body-sm.fontSize}", label-weight: "600",
    context: "{typography.body-sm.fontSize}", context-color: "{colors.text-muted}", input-min-height: "44px",
    input-max-height: "120px", input-font-mobile: "16px", meta-gap: "{spacing.2}", meta-wrap: "wrap", submit-height: "40px",
    submit-height-mobile: "44px", focus-within: "2px solid {colors.focus}", draft-note: "{typography.body-sm.fontSize}"}
  question-card: {
    border: "1px solid color-mix(in srgb, {colors.warning} 45%, {colors.border})", gap: "{spacing.4}",
    question-gap: "{spacing.5}", number: "20px circle, color-mix(warning 14%, surface)",
    progress: "{typography.body-sm.fontSize}", submit-height-mobile: "44px", target-outline: "2px solid {colors.warning}"}
  question-option: {
    min-height: "56px", padding: "12px 16px", gap: "{spacing.2}", radius: "{rounded.md}",
    border: "1px solid {colors.border}", selected-border: "2px solid {colors.accent-strong}",
    selected-background: "color-mix(in srgb, {colors.accent} 8%, {colors.surface})", hit-size: "44px",
    consequence: "{typography.body-sm.fontSize}", consequence-color: "{colors.text-muted}"}
  panel: {
    width: "{spacing.panel-width}", scrim: "{colors.overlay}", background: "{colors.bg-elevated}",
    border-left: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}", head-height: "56px", padding: "{spacing.5}",
    padding-mobile: "{spacing.4}", enter: "{components.motion.duration-slow} {components.motion.easing-emphasized}",
    reduced-motion: "instant, no slide"}
  queue-strip: {
    padding: "{spacing.4}", radius: "{rounded.md}", background: "{colors.surface}", border: "1px solid {colors.border}",
    number: "{typography.h3.fontSize}", bar-height: "6px", bar-radius: "{rounded.full}", batch: "{colors.info}",
    interactive: "{colors.accent-strong}", free: "{colors.surface-muted}", free-border: "1px solid {colors.border-strong}",
    label: "{typography.body-sm.fontSize}", promise-color: "{colors.text-muted}"}
  progress-bar: {
    height: "4px", track: "{colors.surface-muted}", track-border: "1px solid {colors.border-strong}",
    fill: "{colors.accent-strong}", head: "8px", glow: "0 0 12px color-mix(in srgb, {colors.accent} 60%, transparent)",
    radius: "{rounded.full}", motion: "{components.motion.duration-slow} {components.motion.easing-emphasized}",
    paused: "no animation, label stays"}
  spec-ac-list: {
    gap: "{spacing.3}", row-padding: "{spacing.3}", row-border: "1px solid {colors.border}",
    id-font: "{typography.mono-sm.fontSize}", statement: "{typography.body.fontSize}", details-height: "44px"}
  memory-result: {
    padding: "{spacing.4}", radius: "{rounded.md}", border: "1px solid {colors.border}", background: "{colors.surface}",
    title: "{typography.body.fontSize}", meta: "{typography.body-sm.fontSize}", meta-color: "{colors.text-muted}",
    source-color: "{colors.accent-strong}"}
  pwa-prompt: {
    max-width: "420px", padding: "{spacing.4}", radius: "{rounded.lg}", background: "{colors.surface}",
    border: "1px solid {colors.border}", shadow: "{components.elevation.shadow-2}", action-height: "44px", dismiss-size: "44px"}
  focus-ring: {
    width: "2px", color: "{colors.focus}", offset: "2px", radius: "object radius + 2px", forced-colors: "CanvasText"}
---

## Brand & Style

Pulse is a living system: a calm control room where a workspace visibly turns intents into verified work. The canvas is graphite, electric mint is the single live accent, amber marks a decision that needs a human, violet marks memory, and pink marks risk. The character is a precise instrument with a pulse. The interface never depicts intelligence with robots, brains, sparks or neon for its own sake; it shows state honestly and quietly. Motion encodes state ("running", "progress", "arrived") and is never decoration.

The workspace model changes the composition, not the identity. A workspace ("Пространство") is the active product/team context and groups projects, runners and members. A project ("Проект") is one repository with its own runner. An intent belongs to one workspace and has a scope of one or more projects. Work is the active workspace's home; the workspace switcher is the primary context control; the project filter is secondary inside Work. The visual language stays: graphite surfaces, mint live state, amber for questions and acceptance, dot plus words for status, and depth behind "Детали" and panels.

The audience is dual: a professional developer and a person with no programming experience. The default surface is human-first: large steps, plain words, status as text. Engineering depth (changed files, stage ids, branches, sha) lives in panels and in the "Детали" layer. Privacy is visible at the point of doubt, not only on the landing: next to acceptance and changed files there is always one calm sentence that the centre does not receive code.

The composition reference is the clickable mock at [mockups/ux-overhaul.html](mockups/ux-overhaul.html), self-contained: 1440, 1024 and 390 frames, both themes, with workspace "Платформа" (backend, api, web, infra) and "Дизайн-система" (tokens, components, docs). [mockups/screens.html](mockups/screens.html) lists every screen and state as a direct link. The mock is an illustration of direction; this contract wins on conflict. Values come from the token layer in the frontmatter, not from the mock CSS.

**Brand assets.** The product uses the ready assets in `apps/web/public/brand`: `intentra-lockup-dark.png` and `intentra-lockup-light.png` for the wide sidebar and the public header, and `intentra-mark-dark.png` and `intentra-mark-light.png` for the rail, the phone top bar and favicon-sized contexts. The assets are 2x PNGs (`428×108` lockup, `256×256` mark), displayed at half size; they are never recoloured, redrawn or replaced by a generated mark. There is no "PULSE" text beside the logo; Pulse is the internal design-system name, not a visible product word. The assistant presence orb is a separate live element and is not a logo.

Dark theme is the default; light is an equal mode with the same rules and verified contrast. Both themes use one semantic colour map: mint = live/current, violet = memory, amber = human decision, pink = risk, blue = data and verification.

**Spines win on conflict.** When the mock and the spine documents (`DESIGN.md`, `EXPERIENCE.md`) disagree, the spine wins. The mock shows intent; the spines are the contract.

## Colors

The palette has three layers and five meanings. Layers: page canvas, raised chrome, and card surface. Meanings: live (mint), memory (violet), human decision (amber), risk (pink), data (blue); success is its own token. Everything else is neutral and holds the quiet.

**Light theme (2026-12-09).** The previous light theme was too bright: pure white burned and the other colours blended into it. The final light palette is from `.working/light-theme.md`: a muted cool-gray canvas, off-white raised surfaces, a deeper inset, stronger borders and a darker mint; no page or card is pure white. These values and measured pairs are applied here; the dark theme is unchanged. `surface-hover` is the light hover fill; the dark hover stays the unchanged 5% text lift.

- **`bg` / `bg-elevated` / `surface` / `surface-muted`.** Light: `#E7EDF1 → #EEF3F6 → #F7F9FA → #DEE6EC` (canvas, shell, card, inset); `surface-hover` `#D5E0E7`. Dark: `#05070A → #090D12 → #0E131A → #141B24`. Hierarchy comes from tone and border, shadow is secondary.
- **`surface-glass`.** Light `#F7F9FAB8`, composite over `bg` `#F3F6F7`; dark `#FFFFFF0D`. Without `backdrop-filter`, use flat `surface`. Glass is never placed over `surface` or `surface-muted`; sticky top and bottom bars are opaque.
- **`border` / `border-strong`.** Light `#C5D1DA` (decorative: 1.47:1 on `surface`, 1.32:1 on `bg`) and `#6F8492` (functional: 3.69:1 on `surface`, 3.30:1 on `bg`, 3.09:1 on `surface-muted`); dark unchanged (3.33:1 and 3.09:1). `border` never identifies a control on its own.
- **`text` / `text-muted` / `text-faint`.** Light: `#17232B` 13.56:1 on `bg`, 15.16:1 on `surface`, 12.68:1 on `surface-muted`; `#465A68` 6.08 / 6.80 / 5.69; `#526875` 4.95 / 5.53 / 4.63. Dark unchanged: `#E8EEF5` 17.27 / 15.96 / 14.83; `#A6B3C2` 9.46 / 8.13; `#7C8B9C` 5.79.
- **`accent`.** Light `#0C8F72`: 3.43:1 on `bg`, 3.83:1 on `surface`, 3.21:1 on `surface-muted`; the dark ink `#04120E` on it is 4.72:1. Dark `#4FF0C2` is 14.00:1 on `bg`. Light text uses `accent-strong`, never `accent`.
- **`accent-strong`.** Light `#0A6C55`: 5.41:1 on `bg`, 6.05:1 on `surface`, 5.06:1 on `surface-muted`; dark `#1FCBA0` 8.97 / 8.34. Text, links, active labels and the 2 px navigation bar use it.
- **`accent-contrast`.** The handoff calls it `accent-ink`; the contract keeps `accent-contrast` as the token name. `#04120E` on the light and dark mint fill (4.72:1 light, 13.27:1 dark). White on mint is forbidden.
- **Primary action in light.** The light `button-primary` uses `accent-strong` `#0A6C55` as the fill and `surface` `#F7F9FA` as the label (6.05:1), not `accent` with dark ink; the dark theme keeps `accent` with `accent-contrast`. The mock applies the same override. This resolves the token/handoff contradiction.
- **`info`.** Light `#0B5F86` 5.94:1 on `bg`, 6.64:1 on `surface`, 5.55:1 on `surface-muted`; dark `#56D8F2` 12.01:1.
- **`memory`.** Light `#5B3FBF` 6.11:1 on `bg`, 6.84:1 on `surface`, 5.72:1 on `surface-muted`; dark `#A995FF` 8.10:1.
- **`warning`.** Light `#8A5200` 5.41:1 on `bg`, 6.05:1 on `surface`, 5.06:1 on `surface-muted`; dark `#F2B35E` 10.93:1.
- **`danger`.** Light `#A4261D` 6.19:1 on `bg`, 6.92:1 on `surface`, 5.79:1 on `surface-muted`; dark `#FF7C90` 8.20:1.
- **`success`.** Light `#0B6B4A` 5.53:1 on `bg`, 6.18:1 on `surface`, 5.17:1 on `surface-muted`; dark `#4FF0C2` 14.00:1.
- **`focus`.** Light `#0A6C55` 5.41:1 on `bg`, 6.05:1 on `surface`, 5.06:1 on `surface-muted`; dark `#4FF0C2` 14.00:1.
- **`overlay`.** `#0C16208C` light / `#000000A6` dark; no text is placed on it.

Derived tints and borders use `color-mix()` on tokens, never literals. `[ASSUMPTION]` `color-mix()` is available in target browsers; the fallback is flat `surface`.

**Status colour.** A status is always a dot plus words plus colour. Dots: live `accent` (on `surface-muted` — `accent-strong`), waiting/decision `warning`, verification/queue `info`, memory `memory`, accepted/passed `success`, failed `danger`, idle/paused `text-faint`. No surface uses colour alone.

### Theme resolution

Every colour token without a suffix is the light base. A token with a `-dark` twin replaces it in the dark theme; a twin exists only where the value differs. `accent-contrast` works in both themes. Component tokens reference base names only (`{colors.surface}`); the resolver substitutes the `-dark` twin, so component tokens never carry a suffix. The product default is dark (`[data-theme="dark"]`); light is `[data-theme="light"]`; "Системная" follows `prefers-color-scheme`. Theming is one substitution point, so component tokens stay mechanically extractable.

### Stage semantics

Stage names are text. If a stage accent is used in a card, it follows the semantic colours: live `accent`, spec check `memory`, plan and verify `info`, acceptance `warning`; waiting and inactive use `border-strong` / `text-faint`.

### Contrast: key pairs, both themes

Threshold: 4.5:1 for normal text, 3:1 for large text (≥24 px or ≥18.66 px bold), UI borders, rings and icons. For alpha tokens (8-digit hex) and composites the ratio is measured after compositing on the surface where the token actually sits. The light values are from `.working/light-theme.md` and recomputed on the final palette.

| Pair | Threshold | Light | Dark | Result |
|---|---:|---|---|---|
| `text` / `bg` | 4.5 | **13.56** | **17.27** | pass |
| `text-muted` / `bg` | 4.5 | **6.08** | **9.46** | pass |
| `text` / `surface` | 4.5 | **15.16** | **15.96** | pass |
| `text-faint` / `bg` | 4.5 | **4.95** | **5.79** | pass |
| `accent-contrast` / `accent` | 4.5 | **4.72** | **13.27** | pass |
| `accent-strong` / `surface` | 4.5 | **6.05** | **8.97** | pass |
| `accent-strong` / `surface-muted` | 4.5 | **5.06** | **8.34** | pass |
| `danger` / `bg` | 4.5 | **6.19** | **8.20** | pass |
| `warning` / `bg` | 4.5 | **5.41** | **10.93** | pass |
| `info` / `bg` | 4.5 | **5.94** | **12.01** | pass |
| `memory` / `bg` | 4.5 | **6.11** | **8.10** | pass |
| `success` / `bg` | 4.5 | **5.53** | **14.00** | pass |
| `focus` / `bg` (ring) | 3.0 | **5.41** | **14.00** | pass |
| `focus` / `surface-muted` (ring) | 3.0 | **5.06** | **12.03** | pass |
| `accent` / `surface` (ring, dot) | 3.0 | **3.83** | **12.94** | pass |
| `border-strong` / `surface` | 3.0 | **3.69** | **3.33** | pass |
| `text-muted` / `surface-muted` | 4.5 | **5.69** | **8.13** | pass |
| `text` / `surface-muted` | 4.5 | **12.68** | **14.83** | pass |
| `text-faint` / `surface-muted` | 4.5 | **4.63** | **4.98** | pass (light is tight) |
| `border-strong` / `surface-muted` | 3.0 | **3.09** | **3.09** | pass |
| `accent` / `bg` (UI: ring, dot) | 3.0 | **3.43** | **14.00** | pass |
| `text-muted` / `surface-glass` | 4.5 | **6.62** | **8.66** | pass |
| `text-faint` / `surface-glass` | 4.5 | **5.38** | **5.30** | pass |
| `border` / `surface` | 3.0 | **1.47** | **1.26** | fails by design: decorative line, never the only control boundary |
| `accent` / `surface` (as text) | 4.5 | **3.83** | **12.94** | fails in light; use `accent-strong` |
| `accent` / `surface-muted` (UI) | 3.0 | **3.21** | **12.03** | pass |

The contrast table is the AA annex: changing any colour token recomputes every row, not only the changed one. New composite pairs are added with the rule that introduces them. Fixes applied for light: canvas `#E7EDF1`, shell `#EEF3F6`, card `#F7F9FA`, inset `#DEE6EC`, hover `#D5E0E7`, borders `#C5D1DA` / `#6F8492`, text `#17232B` / `#465A68` / `#526875`, accent `#0C8F72`, accent-strong and focus `#0A6C55`, info `#0B5F86`, memory `#5B3FBF`, warning `#8A5200`, danger `#A4261D`, success `#0B6B4A`; the dark theme values are unchanged.

## Typography

Fonts: **Inter** (local, no network request) with `"Segoe UI", system-ui, sans-serif`; **JetBrains Mono** (local) with `ui-monospace, monospace`. Both support Cyrillic; the EN locale keeps the same stack. Numbers, timers, ids, branches, `+/−` counts and counters use mono with `font-variant-numeric: tabular-nums`.

| Role | Size / line / weight / tracking | Font | Where |
|---|---|---|---|
| `display` | 48 / 1.05 / 700 / −0.03em | sans | Landing only ≥768; phone uses `h1` |
| `h1` | 32 / 1.15 / 600 / −0.025em | sans | Page titles, intent title on desktop |
| `h2` | 24 / 1.25 / 600 / −0.02em | sans | Sections, dialogs, intent title on phone |
| `h3` | 18 / 1.35 / 600 / −0.01em | sans | Cards, subsections, empty states |
| `body` | 15 / 1.55 / 400 | sans | Main text, statements, dialog bodies, fields |
| `body-sm` | 13 / 1.5 / 400 | sans | Metadata, tables, option consequences, toasts |
| `label` | 11 / 1.3 / 600 / 0.04em | mono | UPPERCASE section labels, table headers, count badges |
| `mono-sm` | 12 / 1.4 / 400 | mono | Time, counters, ids, branches, diff, short codes |

Rules:

- **15 px is the product base.** The smallest text is `label` 11; there is no text below 11 px except icon glyphs.
- **`label` is not for phrases.** It is UPPERCASE with `0.04em` tracking; never a sentence and never lowercase Russian for decoration.
- **Negative tracking only on display/h1/h2.** Body, body-sm and mono use `0`.
- **Titles aim for two lines** with `text-wrap: balance`; the size never shrinks automatically.
- **No italics.** Emphasis uses weight, colour and size. Underline only for links in prose.
- **RU/EN tolerance.** EN runs 20–30% longer. Buttons, segments, project chips and labels grow with content; `min-width` is 88 px. Ellipsis is allowed only in lists and titles with `title`/full accessible name.
- **Numbers are not translated or declined:** "+186 / −24", "02:14", "4 из 7" are mono; surrounding labels are sans.

Responsive: `display` only ≥768; at 390 the landing uses `h1` (32). The intent title is `h1` (32) on desktop and `h2` (24) on phone while the semantics stay `h1`.

## Layout & Spacing

Scale: **4 / 8 / 12 / 16 / 24 / 32 / 48 / 64**. Values outside the scale are forbidden, except the fixed tokens below.

| Token | Value | Where |
|---|---|---|
| `spacing.page-gutter-desktop` | 40 px | Work area ≥1200 |
| `spacing.page-gutter-tablet` | 24 px | 768–1199 |
| `spacing.page-gutter-mobile` | 16 px | 0–767; 358 px content at 390 |
| `spacing.sidebar-width` | 240 px | Desktop sidebar |
| `spacing.rail-width` | 72 px | Tablet icon rail |
| `spacing.aside-width` | 360 px | Intent "Сейчас" aside ≥1200 |
| `spacing.workspace-switcher-width` | 360 px | Workspace switcher popover |
| `spacing.top-bar-height` | 56 px | Sticky top bar at every breakpoint |
| `spacing.back-row-height` | 56 px | Phone detail back row |
| `spacing.bottom-bar-height` | 64 px | Phone bottom bar without safe area |
| `spacing.bottom-bar-height-safe` | 84 px | Bottom bar plus 20 px home indicator; already includes the inset |
| `spacing.sticky-action-height` | 52 px | Phone sticky primary action |
| `spacing.panel-width` | 760 px | Artifact panel on desktop |
| `spacing.dialog-sm` | 400 px | Small confirmation |
| `spacing.dialog-md` | 560 px | Other dialogs |
| `spacing.sheet-max-width` | 560 px | Phone/tablet sheet |
| `spacing.touch-target` | 44 px | Minimum touch target |
| `spacing.content-max-width` | 1200 px | Maximum content width |

**Grid and breakpoints.** `[ASSUMPTION]` Phone 0–767 (one column, bottom bar only on root surfaces), tablet 768–1199 (left rail 72, one column, aside sections above the timeline, sheets centred at 480–560 px), desktop ≥1200 (sidebar 240 + work area, 1200 content cap, intent timeline + 360 aside). Gutters 40/24/16. At 390 the content is 358 px and no page-level horizontal scroll exists.

**Page rhythm.** Page title → 24 to the first block; sections → 32; cards inside a section → 16 (phone) / 24 (desktop); list rows are separated by `border`, not by margins. Card padding is 16 on phone and 24 on desktop; a nested element takes a radius 4 smaller than its parent and at least 8 px of inset. Work uses a two-column layout on desktop: the attention rail (attention cards, queue strip and health) sits beside the intent list, not above it. On tablet and phone Work is one compact column: composer, attention cards, filters, list, queue and health; the attention rail is not a second column.

**Composer meta row.** The composer is one block: label, context line, then a meta row with the scope chip, the priority chip and the create button. The priority chip is compact (about 100 px), not a full row. The meta row uses `flex-wrap: wrap` with `{components.composer.meta-gap}`; it never overlaps, never clips and never uses a native select. On phone the input takes a full line, the meta row wraps to two lines, the scope chip keeps its own line when needed and the button keeps a 44 px height.

**Layout audit.** The explicit rules: at least 8 px between neighbouring interactive elements; no overlapping interactive elements; no element covers another's hit area; the composer meta row wraps; attention cards, queue strip and system-health rows have clear 16 px gaps; the intent header meta does not collide with the action row; the bottom bar and toasts never cover a control. Audit every surface at **1440, 1280, 1024, 768, 720 and 390 px** and at **200% zoom** (the 720 px frame is the 200% equivalent); no page-level horizontal scroll at any of them. The audit is an acceptance test, not a visual suggestion.

**Sticky zones.** The top bar is 56 px and sticky at every width. On phone, root surfaces keep the 64 px bottom bar (84 with safe area); detail surfaces replace it with a back control in the 56 px top bar and, where the surface has a primary action, the 52 px sticky action plus safe-area padding. The artifact panel covers the content below the top bar on desktop; on phone it is full screen with its own back row. Focus is never obscured: `scroll-padding-top` = top bar + `env(safe-area-inset-top)` + 2 px ring, `scroll-padding-bottom` = sticky bar + 16 px.

Rules: spacing only from the scale; groups use `gap`, not margin hacks; phone controls are at least 44 px; a 16 px icon may live in a 44×44 wrapper. Controls use `min-height`, not fixed `height`; labels, tabs, chips and buttons never use `overflow: hidden`. At 200% text and user text-spacing (line-height 1.5×, letter-spacing .12em, word-spacing .16em) labels wrap, not clip. RU/EN are checked on real content.

## Elevation & Depth

Depth in Pulse is tone, border and rare shadow; glow belongs to live state only. In dark, a card separates from the canvas by tone (`surface` on `bg-elevated`/`bg`) and a hairline; shadow is almost invisible and only lifts overlays. In light, a soft diffuse shadow gives a card physicality, but tone and border still carry the hierarchy.

- **`shadow-1`** (cards): light `0 1px 2px rgba(12,22,32,.06), 0 8px 24px -18px rgba(12,22,32,.28)`; dark `inset 0 1px 0 rgba(255,255,255,.04), 0 24px 48px -44px rgba(0,0,0,.9)`.
- **`shadow-2`** (sheet, dialog, toast, panel, palette): light `0 2px 4px rgba(12,22,32,.08), 0 24px 64px -24px rgba(12,22,32,.35)`; dark `0 40px 120px -32px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06)`.
- **`glow-live`** (live only): light `0 0 40px -24px rgba(14,159,126,.35)`; dark `0 0 60px -30px rgba(79,240,194,.45)`. Carriers: live dot, current progress head, primary button on hover, the orb. Static panels, navigation and headings never glow.
- **`glass-blur`** 14 px, `saturate(1.1)`: only `panel-glass` and overlays above `bg` or a gradient. Under `prefers-reduced-transparency: reduce` or without `backdrop-filter`, use flat `surface`. Glass never sits over `surface`/`surface-muted`; sticky bars are opaque.

Layers top to bottom: tooltip 60 → command palette 50 → panel 45 → toast 40 → dialog 30 → sheet 21 + scrim 20 → popover 15 → sticky bars 10 → content 0. A confirmation opened from an open panel or sheet uses the top overlay layer above the panel, as the mock shows. One layer, one shadow. Do not combine a heavy shadow with a heavy border. Shadow never signals status; status is word, dot, colour. The inset highlight is part of the surface, not a separate shadow, and never replaces a border.

## Shapes

Shapes are soft and instrumental: enough rounding to stay calm, never bubbly. The scale is **xs 6, sm 10, md 14, lg 18, xl 24, full 999**; no other radius exists.

| Token | Value | Carriers |
|---|---|---|
| `rounded.xs` | 6 px | Skeletons, mini labels, inset plates, segmented items |
| `rounded.sm` | 10 px | Inputs, selects, small buttons, icon buttons, project avatar |
| `rounded.md` | 14 px | Large buttons, panels, toasts, phone cards, palette rows |
| `rounded.lg` | 18 px | Cards, dialogs, palette, popover, composer |
| `rounded.xl` | 24 px | Top of a sheet, large overlays |
| `rounded.full` | 999 px | Count badges, status dots, project chips, avatars, orb, progress bar |

Rules: one object, one radius; a nested element takes the parent radius minus 4 (18 → 14, 14 → 10), never below `xs`. Circles only for status dots, avatars and the orb; project chips and progress use `full`. The avatar is a circle; the project avatar is a `rounded.sm` square. The focus ring follows the object radius plus a 2 px offset. Cut corners, stickers and mixed radii on one card are forbidden. Radius never encodes state; a pressed button changes colour/shadow, not shape. A sheet rounds only at the top. Icons use a 24 grid, 1.7 stroke and round caps; the priority icon is the exception and uses a 2 px stroke glyph (double chevron, chevron, equals, chevron down).

## Components

Rules for every component:

- **States.** `default`, `hover`, `active`, `focus-visible`, `disabled`, `loading`. `loading` never replaces `disabled`: the element stays in flow, sets `aria-busy="true"`, and ignores a second click.
- **Focus.** 2 px `{colors.focus}` with 2 px offset and the object radius + 2; only `:focus-visible`; never removed. In `forced-colors`, `outline: 2px solid CanvasText`.
- **Sizes and text.** Controls use `min-height`, not a hard `height`; labels never use `overflow: hidden`; at 200% text and user text-spacing the label wraps. Tokens are the only source of values; prose references `{components.*}` / `{spacing.*}`.
- **Accessibility.** Every action is reachable by keyboard, has a name, a visible focus ring and a 44 px touch target on phone. Status is never colour-only. Icon-only buttons carry `aria-label`. RU/EN labels never clip. Emoji as icons are forbidden.
- **Spacing.** At least 8 px between neighbouring interactive elements; no overlapping hit areas; one block, one focus.

### Motion and transitions

One source of timings: the table below. Components and EXPERIENCE reference it, never repeat values. Easing: `cubic-bezier(.2,.7,.3,1)` standard, `cubic-bezier(.16,1,.3,1)` for entering large layers. Under `prefers-reduced-motion: reduce` every transition is `0.001ms`; pulse, shimmer and drift stop; state stays readable through colour, shape and text.

| Class | Token | Value | Where |
|---|---|---|---|
| fast | `{components.motion.duration-fast}` | 120 ms | Hover/press, tooltip in, toast/dialog out |
| base | `{components.motion.duration-base}` | 200 ms | Segmented, popover, toast, palette, menu |
| slow | `{components.motion.duration-slow}` | 320 ms | Sheet, dialog, panel, progress |
| route | `{components.motion.duration-route}` | 160 ms | Route change: opacity + `translateY(4px)`, shell stays |
| shimmer | `{components.motion.duration-shimmer}` | 2400 ms | Skeletons, indeterminate progress |
| live pulse | `{components.motion.duration-pulse-live}` | 3100 ms | Live dot, current progress head |
| wait pulse | `{components.motion.duration-pulse-wait}` | 3600 ms | Waiting dot |
| memory pulse | `{components.motion.duration-pulse-memory}` | 3800 ms | Memory dot |
| orb pulse | `{components.motion.duration-orb}` | 4400 ms | Presence orb (decorative, switchable) |

Transition rules: a route change fades the content over `{components.motion.duration-route}` with a 4 px upward shift, and the shell does not move; Work → intent preserves filter, search and scroll, and Back restores them; a panel slides from the right on desktop and from the bottom on phone, and Back closes the panel, not the intent; answer submit collapses the question card to its summary with height/opacity and fades the Work card and the notification; a workspace switch crossfades the Work content, closes the switcher, returns focus and updates the URL; a bell → question link closes the popover, scrolls the target into view and focuses it. Under reduced motion all of these are instant; scroll and focus still move correctly.

### Component keys

One component, one English key; Russian names in EXPERIENCE map to it.

| English key | Russian name |
|---|---|
| `logo` / `orb` | Логотип / орб |
| `nav-item` | Пункт навигации |
| `breadcrumbs` | Хлебные крошки |
| `page-header` / `settings-nav` / `danger-zone` | Заголовок страницы / навигация настроек / опасная зона |
| `workspace-switcher` | Переключатель пространства |
| `project-chip` / `priority-icon` / `priority-chip` / `priority-menu` | Чип проекта / иконка приоритета / чип приоритета / меню приоритета |
| `card` / `timeline-card` / `project-group` | Карточка / карточка таймлайна / группа проекта |
| `panel-glass` | Стеклянная панель |
| `button` | Кнопка |
| `badge` / `status-dot` | Счётчик / статус-точка |
| `segmented` | Сегменты |
| `input` / `textarea` / `select` / `combobox` | Поле / многострочное поле / селект / комбобокс |
| `switch` / `checkbox` / `radio` | Переключатель / чекбокс / радио |
| `menu` / `tooltip` / `popover` | Меню / подсказка / поповер |
| `avatar` / `banner` | Аватар / баннер |
| `sheet` / `dialog` / `panel` | Нижний лист / диалог / панель |
| `toast` / `skeleton` / `empty-state` | Тост / скелетон / пустое состояние |
| `list-row` / `data-table` | Строка списка / таблица данных |
| `command-palette` / `notification-bell` | Командная палитра / колокол |
| `composer` / `question-card` / `question-option` | Поле ввода / карточка вопросов / вариант ответа |
| `queue-strip` / `progress-bar` | Очередь и ёмкость / прогресс |
| `spec-ac-list` / `memory-result` / `pwa-prompt` | Спецификация / память / PWA-промпт |

### Status, priority and counts

| Component | Anatomy (tokens) | Behaviour |
|---|---|---|
| Status dot | `{components.status-dot.size}`, tones live/wait/info/memory/success/danger/idle; halo pulse only for live/wait/memory | Always `aria-hidden` and paired with a word. A live dot pulses only when motion is on; in reduced motion it is static. Status changes announce politely. Colour is reinforcement, never the only channel. |
| Count badge | `{components.badge.count-height}`, `{components.badge.count-background}`, `{components.badge.count-foreground}`, cap "99+", width by content | Counts only. Used on the bell, navigation and the "Требует вас" heading. No status, no label, no semantic tint. The accessible name includes the visible number and the object ("Уведомления, 2 новых"). No pulse. |
| Priority icon | `{components.priority-icon.size}`, 2 px stroke, glyphs `{components.priority-icon.urgent-glyph}`, `{components.priority-icon.high-glyph}`, `{components.priority-icon.normal-glyph}`, `{components.priority-icon.low-glyph}`; colours `{components.priority-icon.urgent-colour}`, `{components.priority-icon.high-colour}`, `{components.priority-icon.normal-colour}`, `{components.priority-icon.low-colour}` | The Jira-like glyph is secondary: the chip shows the word next to it, while Work rows show the glyph only with a tooltip and `aria-label` ("Приоритет: Высокий. Нажмите, чтобы изменить."). Double chevron up (urgent), chevron up (high), equals (normal), chevron down (low); the shape encodes the level and colour reinforces it. The row icon has a 32 px desktop hit and 44 px on phone; the chip is 32/44. |
| Priority chip | `{components.priority-chip.*}`, glyph + word + small chevron | The intent header and composer show the glyph and the word ("Высокий") plus a chevron; 32 px desktop / 44 px phone; `surface-muted` with a transparent border; hover raises the text and shows a `border-strong` border; focus adds the 2 px ring. It opens the priority menu. The word means the level without Jira knowledge; the glyph is a quick visual. Tooltip: "Приоритет: Высокий. Нажмите, чтобы изменить." |
| Priority menu | `{components.priority-menu.*}`, desktop popover / phone bottom sheet | Four options, each with glyph, label and one-line consequence: Срочный "Вперёд всей очереди", Высокий "Раньше обычных", Обычный "В порядке очереди", Низкий "После обычных". The current option has a check and a `menuitemradio` checked state. Keyboard: `Enter`/`Space` opens, `↑/↓` moves, `Enter` selects, `Esc` closes and returns focus; selecting closes the menu, returns focus to the chip/icon and announces "Приоритет: Высокий". Colour reinforces, never alone. |

### Shell

| Component | Anatomy | Behaviour |
|---|---|---|
| Workspace switcher | `{components.workspace-switcher.*}` | The primary context control, one per breakpoint: the bottom of the desktop sidebar, the bottom of the tablet rail, the phone top bar. Its accessible name carries the workspace avatar, name, key, role and project count; the sidebar trigger shows all of them, the rail shows the avatar, and the phone chip shows the name and chevron while the project count stays in the accessible name and the popover. A searchable list of workspaces; selecting one crossfades the Work content, persists the active workspace, updates `?workspace=` and returns focus. It is not the project filter; the Work header is a label and Projects has no second switch. |
| Project filter | `{components.project-chip.*}`, `{spacing.1}` | Secondary and local to Work. A chip row under the segments: "Все" is the default, then one chip per project; it scopes the list and the counts. It never changes the workspace, never sets the intent scope and never appears in the top bar as the primary switcher. On phone it is a chip row that wraps. |
| Nav item | `{components.nav-item.*}`; sidebar 240, rail 72, bottom slot ≥`{components.nav-item.bottom-slot-min}` | Active section follows the route. Counters update by SSE without reload; zero is hidden. `aria-current="page"`. The rail shows tooltips on hover/focus and keeps the name in `aria-label`; on touch the label is always visible on the bottom bar. |
| Breadcrumbs | `{components.breadcrumbs.*}` | Every segment is a link except the current one (`aria-current="page"`); separators are `aria-hidden`. The intent breadcrumb starts with the workspace. A long title truncates with `title` and the full name in the accessible label. |
| Command palette | `{components.command-palette.*}` | An accelerator, never the only path. Groups: Actions, Go, Intents, Projects, Runners, Memory. `⌘K`/`Ctrl+K`; on phone a full-screen search sheet. The workspace is the context; the palette can switch it. `Tab` stays inside; `Esc` returns focus. |
| Notification bell | `{components.notification-bell.*}`, count badge | Shows unseen active notifications in the workspace and a "Все" link to the Journal. Not a second inbox: a row is a pointer to the exact question, acceptance or failed step. Opening a row marks it seen and removes it from the bell and the badge; the decision stays in Work until it is answered or resolved, so the two counts may differ. The badge is the unseen count; zero hides it. On phone it opens a bottom sheet with a 44 px close button. |

### Work

| Component | Anatomy | Behaviour |
|---|---|---|
| Work header | `{typography.h1.fontSize}`, non-interactive workspace context label with the workspace mark, `{components.status-dot.*}`, create action | "Работа" and a non-interactive context label with the workspace mark ("Пространство: Платформа · 4 проекта", no chevron); a one-line system status ("2 ответа ждут · 1 исполнитель свободен"); the create action. The second line names the active project filter ("Все" by default). The only workspace switcher is the sidebar/rail bottom button or the phone top bar. |
| Create composer | `{components.composer.*}`, label "Что нужно сделать?", context line, scope chip, priority chip, create button | One calm block, never a dialog and never two stacked UIs. Label "Что нужно сделать?"; context line "Пространство «Платформа» · задачи распределятся по проектам"; scope chip defaults to "Ассистент определит"; its menu offers "Ассистент определит", each workspace project and "Все проекты (4)" only as an explicit choice; priority chip with the word; "Создать". No native selects, no full priority words. Submit creates the intent and opens it. Offline keeps the draft and disables submit with the reason "Создание подождёт сети — черновик сохранён." |
| Filter bar | `{components.segmented.*}`, project chip row, search input | Segments "Все / Ждёт меня / В работе / В очереди / Завершённые" with counts; a project chip row under them ("Все" default, then one chip per project). This is a browse filter, not the intent scope, so it never uses "Ассистент определит". All visible, no "Filters" popover. The project filter is in the URL; the workspace is not changed by it. On phone the segment row scrolls inside its track and the chip row wraps. |
| Attention card | `{components.card.*}` with a 2 px `{colors.warning}` left edge, `{components.status-dot.wait}` + kind, title, workspace · project(s), age, one action | One card per decision, not per notification: questions (N), acceptance ready, failed check, no runner for a scoped project, runner offline that blocks the project. Acting or resolving removes it in place without a reload. |
| Intent row | `{components.list-row.*}`; state dot + words, project chips, priority icon button, stage, time in state, author, inline pause/retry | The row shows the glyph only, with a tooltip and `aria-label` ("Приоритет: Высокий. Нажмите, чтобы изменить.") and a 32 px desktop / 44 px phone hit; the icon opens the same priority menu. The title is the only link, stretched over the row; the action menu is a sibling with its own 44 px target. Opening a row keeps the filter, search and scroll. No full priority word in the row. |
| Queue strip | `{components.queue-strip.*}` | Owners see the queue per project, free slots, reserved interactive share and a link to Runners. Capacity is in slots and jobs, never tokens. The legend names batch, interactive and free, and the workspace total is the sum of the projects. |
| System health | compact rows: last results, checks in the last day, runners online | In the desktop rail below the attention cards; below the list on tablet and phone. Never dashboard cards as the main event. A failed item links to its cause. A stale snapshot shows an as-of time and "Обновить". |

### Intent

| Component | Anatomy | Behaviour |
|---|---|---|
| Intent details (advanced) | Sheet from "Детали" | Runner groups: one auto group with the whole scope by default; split the scope, move projects between groups, pin a group to a runner bound to every project in it; the pinned group shows its runner, the waiting reason and "Продолжить на авто" | Choose a runner; continue on auto; split or merge a group |
| Intent header | Breadcrumb with the workspace, `h1`, status dot + words, scope label/chips, priority chip, participants, actions | The header names the workspace. Before the scope is confirmed it reads "Проекты: определит ассистент"; after confirmation it shows the project chips ("backend", "api", "web"; "всё пространство" when all). The plan distributes tasks only after confirmation. Actions that apply now: Начать, Пауза, Продолжить, Повторить, Принять. Cancel and drop sit behind one overflow action with a confirmation that states the consequence. The meta row does not collide with the actions; it wraps. |
| Attention banner | `{components.banner.warning-*}` with a "К вопросам" action | Single banner above the timeline: "2 вопроса ждут ответа. Ответьте на всё одной отправкой." Scrolls to the question card and sets focus to its heading. Disappears when the batch is submitted. One banner per surface. |
| Timeline | Vertical stack of `{components.timeline-card.*}` with `{spacing.4}` gap | Durable cards, not an endless chat. When questions are open, the question card is the first card after the statement and the conversation follows it; otherwise the order is conversation, plan, progress, verification, acceptance. System cards collapse to one line and expand on demand. The discussion card holds the full-width composer as its last element. One intent, one screen; project grouping is a section, not a page. |
| Conversation | `{components.card.*}` + avatar + message bubbles: user `{colors.accent}` with `{colors.accent-contrast}`, assistant `{colors.surface-muted}` with `{colors.text}` | One discussion card holds the messages; on a working intent it collapses to a one-line summary. The messages scroll in a bounded region above the composer inside the open card. Markdown is sanitised. "Печатает…" is an indicator, not a time promise. `Enter` sends, `Shift+Enter` makes a newline; a failed send keeps the text and offers "Повторить". |
| Question card | `{components.question-card.*}`, warning border, numbered questions, scope question first, one submit | The scope question is the first question: "Какие проекты затронуть?" with the detected project set recommended, never preselected. The human confirms or adjusts it with toggleable project chips and a free-text path. The remaining questions follow, each with a 2–4 option radio group. Every question has "Свой вариант" and "Не знаю, решите сами". One "Ответить все" for the batch. |
| Question option | `{components.question-option.*}`, project chips for scope options | The whole row is the hit target; the selected state uses a 2 px `{colors.accent-strong}` border and an 8% mint tint. Non-scope options only; the scope question uses project chips, not this row. A recommendation label is text, not a badge. Keyboard: arrows move and select, `Space` selects. |
| Now card ("Сейчас") | `{components.card.*}`, stage dot, active project and task, what · next, meta rows, primary action, panel links | Shows current stage, the active project and task, what is happening, what is next, time in state, queue position and reason, the interactive-lane promise, and the primary action ("Принять" when acceptance is ready). On desktop it is a sticky 360 px aside; on tablet and phone it moves above the timeline and loses stickiness. |
| Artifact panel | `{components.panel.*}`; 760 px right panel on desktop, full screen with a back row on tablet/phone; deep link `?panel=<id>` | Panels: `spec`, `plan`, `execution`, `checks`, `files`, `acceptance`. The plan, execution and checks group by project with a `{components.project-group.*}` heading. The task view is `execution` focused on `?task=<id>`; the URL stays under the intent. Opening a panel pushes history, so Back closes it. No artifact tabs. |
| Acceptance card | `{components.card.*}` with warning tint, per-project checks, changed-files summary, overall decision | Shows what is accepted, the per-project check summary (backend green, api green, web waiting), the changed-files summary, the privacy line and the consequence ("Ветка останется на раннере, мерж — вручную"). Acceptance is pending-then-confirmed; only a workspace owner sees the action. A project without a runner shows "Нужен раннер проекта web" with a connect link; it blocks acceptance, not the whole intent. |

### Overlays and forms

| Component | Anatomy | Behaviour |
|---|---|---|
| Inline edit | Current value as a button; input in place; save/cancel; `{components.input.*}` | For a single field (title, workspace name, project name, a setting value). `Enter` saves, `Esc` cancels with no write; the save is optimistic with rollback and an inline error. A modal is never used for a one-field change. Focus returns to the value. |
| Sheet | `{components.sheet.*}` | Phone: bottom sheet with a handle, a 44 px "Закрыть" button, `Esc`, swipe/tap on scrim. Desktop: a `{components.sheet.side-width}` side sheet. Used for connect-a-runner, the "More" menu, the bell on phone and a phone confirmation. Not for routine edits. |
| Dialog | `{components.dialog.*}` | Blocking or destructive decisions only: accept, cancel, drop, revoke runner, delete, remove a workspace member. Title is a question; the consequence is one line; the primary names the verb; focus starts on the safe action; `Esc` cancels and focus returns. No nested dialogs; no dialog chains. |
| Toast | `{components.toast.*}` | Only user-initiated feedback. Auto-dismiss 4 s for success/info without an action; an error or action toast persists until dismissed. Max 3; 44 px close; hover/focus pauses. A toast never carries the only copy of an error; the error stays inline. No arrival toasts for background events. |
| Banner | `{components.banner.*}` | One per surface for a state: offline, live paused, stale, memory degraded, no runner for a project. `role="status"`; text + one action; dismissible only when it does not block. A banner never replaces an inline error. |
| Skeleton | `{components.skeleton.*}` | Repeats the target geometry; appears only after 120 ms; `aria-busy` on the container and `aria-hidden` on the shapes. Reduced motion keeps the fill and the `border-strong` outline. Background refresh keeps old data and shows a thin indicator; no skeleton. |
| Empty / error / offline | `{components.empty-state.*}` + `{components.banner.*}` | Empty: title, one human sentence, one action. Error: what happened, consequence, what to do, "Повторить"; a later-page error keeps the loaded rows. Offline: cached data plus "Нет связи. Показаны последние загруженные данные." and a retry. A queued job is never shown as idle. |

### Controls and data

| Component | Anatomy | Behaviour |
|---|---|---|
| Segmented | `{components.segmented.*}` | One tab implementation, for 2–5 mutually exclusive choices: Work filters, theme, settings, journal filter. `role="group"` with `aria-pressed`; arrows move, `Enter/Space` choose. Phone variant scrolls inside its own track with an edge mask; active item has a surface fill and a ring, never a colour-only cue. |
| Project chip | `{components.project-chip.*}` | A text chip with the project key; a row or card shows the intent scope with up to three chips and "+N"; the selected state uses an `accent-strong` border and an 8% tint. Never colour-only; the key is text. On phone the chip grows to a 44 px touch target. |
| Input / combobox | `{components.input.*}`, `{components.combobox.*}` | Visible label, helper, error with `aria-invalid` + `aria-describedby`; focus moves to the first error. Time zone and long pickers are searchable comboboxes, never hundreds-item listboxes; the workspace switcher and project filter are custom lists and chips, not native selects. |
| Switch / checkbox / radio | `{components.switch.*}`, `{components.checkbox.*}`, `{components.radio.*}` | Native semantics, visible label, `aria-checked`; `Space` toggles, arrows move radio. A change applies immediately; an error rolls back and explains inline. Checkbox for multi-select, radio for one-of, switch for a single on/off setting. |
| Menu / tooltip / popover | `{components.menu.*}`, `{components.tooltip.*}`, `{components.popover.*}` | Trigger carries `aria-haspopup`/`aria-expanded`/`aria-controls`. `Esc` and outside click close and return focus. A tooltip is never the only name and contains no interactive content; the priority chip/row icon's word lives in its tooltip and label. One popover at a time; no popover over a dialog. |
| Avatar | `{components.avatar.*}` | Initials fallback; the image comes from Pocket ID, never uploaded to the product. Decorative next to a visible name (`aria-hidden`); a clickable avatar has a name. The project avatar is a `rounded.sm` square with the key; the workspace avatar uses the project-avatar shape with the workspace initial. |
| List row / table | `{components.list-row.*}`, `{components.data-table.*}` | Table rows never open on click; the row title is a link and actions are separate 44 px buttons. Sortable headers carry `aria-sort`; `caption` describes the data. Below 768 the same DOM becomes cards with `data-label` captions; no horizontal scroll. Pagination is "Показать ещё 50", not infinite scroll. |
| Progress | `{components.progress-bar.*}` | Determinate with `aria-valuenow` and a text version; indeterminate only when the work truly has no estimate, with `aria-valuetext="Прогресс неизвестен"`. Paused stops animation but keeps the label. The track keeps a `border-strong` outline in reduced motion and `forced-colors`. |

### Surface layouts

Every non-Work surface uses the shared page header, the shared row/card/table and the shared states. The visual pattern, not a new component:

| Surface | Header | Content pattern | Primary / secondary |
|---|---|---|---|
| Projects | `{components.page-header.*}`, workspace context, "Создать проект" | Search + filter row; repository rows/cards (key, branch, runner, open intents, last activity, role, health); empty state | Open a project; create (owner) |
| Workspace settings | Header with "Пространство", key, role chip; the owner edits, editors and viewers read a summary | `{components.settings-nav.*}`; name/key form; member table; invite; project list; reserved share; `{components.danger-zone.*}`; the read-only summary hides the forms and actions | Save; invite; leave/delete behind danger zone (owner) |
| Project detail | Header with the repository key, branch, runner and role | Tabs: overview, inherited access, settings, runners; shared table/card; no duplicate membership | Open runner; edit settings (owner) |
| Runners | Header with workspace total and per-project capacity | Capacity hero, queue table, runner rows grouped by project, connect sheet; "Нужен раннер проекта X" | Connect; pause batch; open job |
| Memory | Header with workspace and project scope | Search, type filter, claim rows with freshness/source, "Почему так" sheet; degraded banner | Search; open source |
| Journal | Header with workspace history | Filters "Все / Решённые / Прочитанные", date groups, shared rows; no actions | Open an old item |
| Settings | Header with the profile; user vs workspace context | `{components.settings-nav.*}`; profile, time zone, theme, language, motion, density, PWA; notification settings with event matrix | Save; install; enable channels |
| Agents | Header with the admin-only badge | Catalogue rows, enable switch, edit sheet, skills; non-admin forbidden panel | Enable; edit; create |
| Public | Public header with the lockup | Landing, login, register, auth error, 404; shared empty/error states | Sign in; retry |
| CLI | Terminal-like header and transcript | The four jobs as a transcript; `--json`, help, `--no-color` | Run; copy link |

## Do's and Don'ts

| Do | Don't |
|---|---|
| Workspace is the primary context; project is one repository inside it | Treat a project as the top-level context or put the project filter where the workspace switcher belongs |
| One workspace switcher per breakpoint: bottom of the sidebar, bottom of the rail, phone top bar | A second switcher in the Work header or a "Сменить пространство" button on Projects |
| One intent, one scope, one plan; the assistant proposes the projects and the human confirms in the batch | Ask the human to write the same task once per project or copy the intent per repository |
| Mint `{colors.accent}` only for live/current/primary: live dot, current progress, primary button | Paint page backgrounds, headings or static navigation icons mint "for style" |
| Status = dot + word + `aria` label | Encode status with colour alone |
| Priority = chip with glyph + word in the intent header/composer; glyph-only in Work rows with a tooltip/`aria-label`; menu options carry the label and consequence; `menuitemradio` checked | A segmented priority strip; a full priority word in a row; a badge plus a dropdown; colour-only priority; four signal bars |
| One count badge (`{components.badge.count-*}`), one cap "99+", width by content | A badge for status, a second badge system, or a count with no way to clear it |
| Text on light surfaces in `{colors.accent-strong}` (6.05:1), not `{colors.accent}` | `accent` as 13–15 px text on the light surface (3.83:1) |
| Dark ink `{colors.accent-contrast}` on a mint fill (4.72:1); hover `brightness(1.06)`, active `brightness(.98)` | White on `{colors.accent}` (4.05:1), or an `accent-strong` fill under dark ink (3.00:1) |
| Control borders in `{colors.border-strong}`; decorative lines in `{colors.border}` | Outline a field with `{colors.border}` only, or remove a border without a fill/shadow |
| Focus 2 px `{colors.focus}` + 2 px offset everywhere | Remove the outline or replace it with a colour change without a ring |
| At least 8 px between neighbouring interactive elements; no overlapping hit areas | A composer meta row that collides, a toast over a control, or a bottom bar over the last row |
| Composer as one block: label, context line, scope chip default "Ассистент определит", priority chip, create | Native selects, full priority words, "Все проекты" as the default, or two stacked UIs inside the composer |
| Radii only from the scale (card 18, panel 14, input/button 10, sheet 24) | Any radius outside `rounded.*` |
| Shadow only on card/sheet/dialog/toast/panel/palette; glow only on live | A neon shadow on static panels, a shadow on every row |
| Glass only above `bg`/gradient; sticky bars opaque; fallback `surface` | Glass above `surface`/`surface-muted` or under a sticky bar with text |
| Motion only from the Motion table; 160 ms route transition; static states under reduced motion | A route flash, a state change longer than 400 ms, or parallax |
| Skeletons/track: `surface-muted` + 1 px `border-strong`; `forced-colors` → `CanvasText` | A skeleton or track with no outline that disappears in reduced motion or `forced-colors` |
| Brand: the ready lockup/mark PNGs, 2x displayed at half, no recolour | A generated mark, a redrawn logo or "PULSE" text beside the logo |
| Dark default; light equal and verified | Treat light as a filter and test only dark |
| Privacy visible at doubt points (acceptance, changed files, runners) | Hide privacy on the landing only |
| A question card with one submit and a recommendation marked, not preselected | Per-question submit, a dialog per question, or a preselected recommendation |
| A queued job named honestly ("Ждёт свободный слот", position, reason) | "No active stage" for both idle and queued |
| A notification that resolves with its decision and leaves the active surface | A dismiss-only notification, a second inbox, a toast for background events |

## Decisions & open assumptions

Marked `[ASSUMPTION]` in the text; this is the register of choices that wait for a contract or a mock. When a source appears, a choice is confirmed or replaced.

- [ASSUMPTION] The workspace switcher popover is 360 px and its trigger is 44 px; the project filter is a chip row labelled "Все", not a select. The switcher sits at the bottom of the sidebar/rail and in the phone top bar; the Work header is a label. The composer scope defaults to "Ассистент определит"; the menu offers the assistant, each project and "Все проекты (N)" only as an explicit choice. The mock is the source for the exact trigger placement.
- [ASSUMPTION] The brand lockup displays at 214×54 on the desktop sidebar and 160×40 compact; the mark at 32×32 on the rail and 28×28 in the phone top bar. The PNGs are 2x and are never recoloured or regenerated.
- [ASSUMPTION] Priority is a chip + menu: the chip is 32 px (44 px on phone) with the glyph and word; the menu is a 280 px popover (bottom sheet on phone) with four `menuitemradio` options at 40/48 px; Work rows use a 16 px glyph with a 32/44 px hit. The glyph is secondary; the label, consequence and `aria-label` carry the meaning.
- [ASSUMPTION] The composer scope defaults to "Ассистент определит"; the menu offers the assistant, each workspace project and "Все проекты (N)" as an explicit choice. The Work project filter is a browse filter labelled "Все", not the intent scope.
- [ASSUMPTION] The workspace switcher is one control per breakpoint: the bottom of the desktop sidebar, the bottom of the tablet rail, the phone top bar. The Work header is a non-interactive context label; Projects has no "Сменить пространство" button.
- [ASSUMPTION] Light theme: approved mocks are dark only; light surfaces, tints and shadows derive from the token table. Breakpoints 768/1200, the 360 px "Сейчас" aside and the 760 px panel come from the 390/1024/1440 frames and the model.
- [ASSUMPTION] Sheets are phone/tablet; desktop confirmation and destructive decisions use dialogs (400/560); a runner connection uses a 480 px side sheet on desktop. Artifact panels are a separate layer at 760 px.
- [ASSUMPTION] Toast: 4000 ms only for user-initiated success/info without an action; an error or action toast persists; success/info `role="status"`, error `role="alert"`; hover/focus pauses.
- [ASSUMPTION] Command palette: 640 px, top 15vh, max 70vh, 8 visible rows; phone is a full-screen search sheet. The workspace is the context and can be switched from the palette.
- [ASSUMPTION] Hover uses `brightness(1.06)` and active uses `brightness(.98)`; the label keeps at least 4.5:1 (primary 4.55:1 active, 5.27:1 hover). Density: row 48/56, table header 40, top bar 56 px.
- [ASSUMPTION] `color-mix()` is available in target browsers; fallback is flat `surface`. Empty states use the orb or a 24 px icon, text and one CTA; no raster illustrations.
- [ASSUMPTION] Table → card below 768: same DOM, headings visually hidden, `data-label` captions; no separate list. The conversation message limit is 20 000 characters, matching `SubmitMessageInput`.
- [ASSUMPTION] The layout audit is an acceptance test at 1440, 1280, 1024, 768 and 390 px and 200% zoom; it fails on any overlapping interactive element, less than 8 px between neighbours, a page-level horizontal scroll, or a bottom bar/toast covering a control.
- [ASSUMPTION] `surface-hover-dark` `#1A2026` is the unchanged dark hover equivalent; the light handoff supplies only `surface-hover` `#D5E0E7`.
- Surface states are fully specified in EXPERIENCE (State Patterns); this document defines their visual form only.
