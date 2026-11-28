---
name: Intentra Pulse
description: 'Визуальная система Intentra: спокойная живая диспетчерская — графит, электрическая мята, семь стадий; тёмная тема по умолчанию, светлая — полноценный равноправный режим.'
status: final
updated: '2026-11-27'
colors:
  # Тёмная тема — дефолт продукта; светлая — равноправный режим.
  # База = светлая тема; суффикс -dark = тёмная. Твин заводится только там, где значение отличается.
  # Правило подстановки и дефолт — в разделе Colors → Theme resolution.
  bg: '#F5F8FA'
  bg-dark: '#05070A'
  bg-elevated: '#FFFFFF'
  bg-elevated-dark: '#090D12'
  surface: '#FFFFFF'
  surface-dark: '#0E131A'
  surface-muted: '#EDF2F5'
  surface-muted-dark: '#141B24'
  surface-glass: '#FFFFFFB8'
  surface-glass-dark: '#FFFFFF0D'
  border: '#D8E1E8'
  border-dark: '#FFFFFF17'
  # border-strong исправлен по контрасту: 2.03:1 и 1.60:1 были ниже 3:1 для границ контролов.
  border-strong: '#788997'
  border-strong-dark: '#FFFFFF5C'
  text: '#0C1620'
  text-dark: '#E8EEF5'
  text-muted: '#55636F'
  text-muted-dark: '#A6B3C2'
  # text-faint исправлен по контрасту: 3.32:1 на bg было ниже 4.5:1.
  text-faint: '#62707B'
  text-faint-dark: '#7C8B9C'
  accent: '#0E9F7E'
  accent-dark: '#4FF0C2'
  accent-strong: '#0B7A5E'
  accent-strong-dark: '#1FCBA0'
  # accent-contrast исправлен: белый на accent давал 3.34:1; #04120E даёт 5.72:1 и 13.27:1.
  accent-contrast: '#04120E'
  info: '#0B6FA4'
  info-dark: '#56D8F2'
  memory: '#6A4FD1'
  memory-dark: '#A995FF'
  warning: '#9A5B00'
  warning-dark: '#F2B35E'
  danger: '#B3261E'
  danger-dark: '#FF7C90'
  success: '#12734A'
  success-dark: '#4FF0C2'
  focus: '#0C9777'
  focus-dark: '#4FF0C2'
  overlay: '#0C16208C'
  overlay-dark: '#000000A6'
typography:
  font-sans:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    note: 'Inter хостится локально; сетевых запросов шрифтов нет.'
  font-mono:
    fontFamily: '"JetBrains Mono", ui-monospace, monospace'
    note: 'JetBrains Mono хостится локально; tabular-nums для чисел, id, веток и таймеров.'
  display:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    fontSize: '48px'
    fontWeight: '700'
    lineHeight: '1.05'
    letterSpacing: '-0.03em'
  h1:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    fontSize: '32px'
    fontWeight: '600'
    lineHeight: '1.15'
    letterSpacing: '-0.025em'
  h2:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    fontSize: '24px'
    fontWeight: '600'
    lineHeight: '1.25'
    letterSpacing: '-0.02em'
  h3:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    fontSize: '18px'
    fontWeight: '600'
    lineHeight: '1.35'
    letterSpacing: '-0.01em'
  body:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    fontSize: '15px'
    fontWeight: '400'
    lineHeight: '1.55'
    letterSpacing: '0'
  body-sm:
    fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: '400'
    lineHeight: '1.5'
    letterSpacing: '0'
  label:
    fontFamily: '"JetBrains Mono", ui-monospace, monospace'
    fontSize: '11px'
    fontWeight: '600'
    lineHeight: '1.3'
    letterSpacing: '0.04em'
    note: 'UPPERCASE; только служебные подписи, никогда — фразы.'
  mono-sm:
    fontFamily: '"JetBrains Mono", ui-monospace, monospace'
    fontSize: '12px'
    fontWeight: '400'
    lineHeight: '1.4'
    letterSpacing: '0'
    note: 'Tabular numerals; числа, id, таймеры, ветки, +/− строк.'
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
  right-rail-width: '340px'
  top-bar-height: '56px'
  bottom-bar-height: '64px'
  # 84px = 64px бара + 20px safe-area (home indicator); токен уже включает вставку, не складывать с 64.
  bottom-bar-height-safe: '84px'
  bottom-bar-safe-inset: '20px'
  front-office-width: '420px'
  project-switcher-width: '320px'
  dialog-sm: '400px'
  dialog-md: '560px'
  sheet-max-width: '560px'
  touch-target: '44px'
  content-max-width: '1200px'
components:
  # Общие группы токенов (не компоненты): глубина и движение.
  elevation:
    shadow-1: '0 1px 2px rgba(12,22,32,.06), 0 8px 24px -18px rgba(12,22,32,.28)'
    shadow-1-dark: 'inset 0 1px 0 rgba(255,255,255,.04), 0 24px 48px -44px rgba(0,0,0,.9)'
    shadow-2: '0 2px 4px rgba(12,22,32,.08), 0 24px 64px -24px rgba(12,22,32,.35)'
    shadow-2-dark: '0 40px 120px -32px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06)'
    glow-live: '0 0 40px -24px rgba(14,159,126,.35)'
    glow-live-dark: '0 0 60px -30px rgba(79,240,194,.45)'
    glass-blur: '14px'
    glass-saturate: '1.1'
  motion:
    duration-fast: '120ms'
    duration-base: '200ms'
    duration-slow: '320ms'
    duration-shimmer: '2400ms'
    duration-pulse-live: '3100ms'
    duration-pulse-wait: '3600ms'
    duration-pulse-memory: '3800ms'
    duration-current: '3100ms'
    duration-orb: '4400ms'
    easing-standard: 'cubic-bezier(.2,.7,.3,1)'
    easing-emphasized: 'cubic-bezier(.16,1,.3,1)'
    easing-linear: 'linear'
    reduced-motion: '0.001ms'
  logo:
    mark-size: '24px'
    mark-size-sm: '20px'
    wordmark-size: '18px'
    wordmark-size-sm: '16px'
    wordmark-weight: '600'
    wordmark-tracking: '-0.03em'
    clear-space: '12px'
    min-size: '16px'
    color: 'currentColor'
    raster: 'none'
  orb:
    size-xs: '18px'
    size: '26px'
    size-md: '32px'
    core: '{colors.accent}'
    ring: '{colors.accent}'
    ring-offset: '5px'
    glow: '{components.elevation.glow-live}'
    pulse: '{components.motion.duration-orb}'
    reduced-motion: 'static ring, no pulse'
  nav-item:
    height: '40px'
    padding-x: '{spacing.3}'
    gap: '{spacing.2}'
    radius: '{rounded.sm}'
    icon: '18px'
    label: '{typography.body-sm.fontSize}'
    foreground: '{colors.text-muted}'
    hover-background: 'color-mix(in srgb, {colors.text} 5%, transparent)'
    # Активный раздел: заливка surface-muted + текст text + иконка/полоса accent-strong. Без полупрозрачного акцента.
    active-background: '{colors.surface-muted}'
    active-foreground: '{colors.text}'
    active-icon: '{colors.accent-strong}'
    active-bar: '2px solid {colors.accent-strong}'
    counter-height: '18px'
    counter-min-width: '18px'
    counter-padding-x: '5px'
    counter-background: '{colors.warning}'
    counter-foreground: '{colors.bg}'
    counter-font: '{typography.mono-sm.fontSize}'
    rail-size: '48px'
    bottom-slot-min: '64px'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  breadcrumbs:
    height: '32px'
    gap: '{spacing.1}'
    font: '{typography.body-sm.fontSize}'
    color: '{colors.text-muted}'
    current-color: '{colors.text}'
    separator: '{colors.text-faint}'
  project-switcher:
    width: '{spacing.project-switcher-width}'
    trigger-height: '40px'
    search-height: '40px'
    row-height: '44px'
    padding: '{spacing.2}'
    radius: '{rounded.md}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    avatar: '24px'
    meta: '{typography.body-sm.fontSize}'
    meta-color: '{colors.text-muted}'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  front-office:
    width: '{spacing.front-office-width}'
    background: '{colors.bg-elevated}'
    border: '1px solid {colors.border}'
    radius-top: '{rounded.xl}'
    header-height: '{spacing.top-bar-height}'
    history-gap: '{spacing.3}'
    message-max-width: '80%'
    message-max-chars: '20000'
    bubble-user-background: '{colors.accent}'
    bubble-user-foreground: '{colors.accent-contrast}'
    bubble-assistant-background: '{colors.surface-muted}'
    bubble-assistant-foreground: '{colors.text}'
    composer-min-height: '44px'
    composer-max-height: '120px'
    close-size: '44px'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  button-primary:
    background: '{colors.accent}'
    foreground: '{colors.accent-contrast}'
    border: '1px solid #FFFFFF38'
    inner-highlight: 'inset 0 1px 0 #FFFFFF59'
    radius: '{rounded.sm}'
    radius-lg: '{rounded.md}'
    height-sm: '32px'
    height: '40px'
    height-lg: '46px'
    height-mobile: '44px'
    height-lg-mobile: '52px'
    padding-x: '18px'
    font-size: '{typography.body-sm.fontSize}'
    font-weight: '600'
    gap: '{spacing.2}'
    hover-filter: 'brightness(1.06)'
    active-filter: 'brightness(.94)'
    disabled-opacity: '.45'
    focus: '2px solid {colors.focus}'
    focus-offset: '2px'
    loading: '14px arc in currentColor, 700ms linear, label сохраняется'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  button-secondary:
    inherits: 'button-primary'
    background: '{colors.surface-muted}'
    foreground: '{colors.text}'
    border: '1px solid {colors.border-strong}'
    radius: '{rounded.sm}'
    height: '40px'
    height-mobile: '44px'
    padding-x: '16px'
    hover-border: '{colors.border-strong}'
    hover-background: 'color-mix(in srgb, {colors.text} 6%, {colors.surface-muted})'
    active-filter: 'brightness(.97)'
    disabled-opacity: '.45'
    focus: '2px solid {colors.focus}'
  button-ghost:
    inherits: 'button-primary'
    background: 'transparent'
    foreground: '{colors.text}'
    border: '1px solid transparent'
    radius: '{rounded.sm}'
    height: '40px'
    height-mobile: '44px'
    padding-x: '16px'
    hover-background: '{colors.surface-muted}'
    active-background: 'color-mix(in srgb, {colors.text} 8%, {colors.surface})'
    disabled-opacity: '.45'
    focus: '2px solid {colors.focus}'
  button-danger:
    inherits: 'button-primary'
    background: '{colors.danger}'
    foreground: '{colors.bg}'
    radius: '{rounded.sm}'
    height: '40px'
    height-mobile: '44px'
    padding-x: '16px'
    hover-filter: 'brightness(1.06)'
    active-filter: 'brightness(.94)'
    disabled-opacity: '.45'
    focus: '2px solid {colors.focus}'
  button-memory:
    inherits: 'button-primary'
    background: '{colors.memory}'
    foreground: '{colors.bg}'
    radius: '{rounded.sm}'
    height: '40px'
    height-mobile: '44px'
    padding-x: '16px'
    hover-filter: 'brightness(1.06)'
    disabled-opacity: '.45'
    focus: '2px solid {colors.focus}'
  card:
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    radius: '{rounded.lg}'
    padding-mobile: '{spacing.4}'
    padding: '{spacing.5}'
    shadow: '{components.elevation.shadow-1}'
    hover-border: 'color-mix(in srgb, {colors.accent} 24%, {colors.border})'
    live-tint: 'linear-gradient(180deg, color-mix(in srgb, {colors.accent} 8%, {colors.surface}), {colors.surface})'
    warning-tint: 'linear-gradient(135deg, color-mix(in srgb, {colors.warning} 8%, {colors.surface}), {colors.surface})'
    memory-tint: 'linear-gradient(135deg, color-mix(in srgb, {colors.memory} 8%, {colors.surface}), {colors.surface})'
  panel-glass:
    background: '{colors.surface-glass}'
    blur: '{components.elevation.glass-blur}'
    saturate: '{components.elevation.glass-saturate}'
    border: '1px solid {colors.border}'
    inner-highlight: 'inset 0 1px 0 #FFFFFF0D'
    radius: '{rounded.md}'
    fallback: '{colors.surface}'
  badge:
    height-sm: '20px'
    height: '22px'
    padding-x: '8px'
    radius: '{rounded.full}'
    font: '{typography.label.fontSize}'
    font-weight: '600'
    tracking: '0.04em'
    text-transform: 'uppercase'
    neutral-foreground: '{colors.text-muted}'
    neutral-background: '{colors.surface-muted}'
    neutral-border: '1px solid {colors.border}'
    mint-foreground: '{colors.accent-strong}'
    mint-background: 'color-mix(in srgb, {colors.accent} 7%, {colors.surface})'
    mint-border: '1px solid color-mix(in srgb, {colors.accent} 22%, transparent)'
    warning-foreground: '{colors.warning}'
    warning-background: 'color-mix(in srgb, {colors.warning} 7%, {colors.surface})'
    memory-foreground: '{colors.memory}'
    memory-background: 'color-mix(in srgb, {colors.memory} 7%, {colors.surface})'
    info-foreground: '{colors.info}'
    info-background: 'color-mix(in srgb, {colors.info} 7%, {colors.surface})'
    danger-foreground: '{colors.danger}'
    danger-background: 'color-mix(in srgb, {colors.danger} 7%, {colors.surface})'
    count-height: '16px'
    count-min-width: '16px'
    count-padding-x: '5px'
    count-background: '{colors.warning}'
    count-foreground: '{colors.bg}'
    count-font: '{typography.mono-sm.fontSize}'
    count-cap: '99+'
    # Внутри 8% тинтованной карточки семантический текст запрещён: нейтральный бейдж + смысловая точка.
    on-tint-foreground: '{colors.text-muted}'
    on-tint-background: '{colors.surface-muted}'
    on-tint-border: '1px solid {colors.border}'
  status-dot:
    size-sm: '5px'
    size: '6px'
    size-lg: '8px'
    live: '{colors.accent}'
    live-on-muted: '{colors.accent-strong}'
    wait: '{colors.warning}'
    memory: '{colors.memory}'
    info: '{colors.info}'
    idle: '{colors.text-faint}'
    pulse-live: '{components.motion.duration-pulse-live}'
    pulse-wait: '{components.motion.duration-pulse-wait}'
    pulse-memory: '{components.motion.duration-pulse-memory}'
    reduced-motion: 'static dot, no halo'
  stage-rail:
    node: '20px'
    node-compact: '16px'
    track: '2px'
    track-color: '{colors.surface-muted}'
    track-border: '1px solid {colors.border-strong}'
    progress-from: '{colors.accent-strong}'
    progress-to: '{colors.accent-strong}'
    label: '{typography.body-sm.fontSize}'
    sub: '{typography.mono-sm.fontSize}'
    gap: '{spacing.2}'
    compact-height: '5px'
    compact-gap: '4px'
    done-color: '{colors.accent}'
    done-icon: '{colors.accent-contrast}'
    current-border: '2px solid {colors.accent-strong}'
    current-halo: '0 0 0 4px color-mix(in srgb, {colors.accent} 10%, transparent), 0 0 22px color-mix(in srgb, {colors.accent} 45%, transparent)'
    next-border: '1.5px solid {colors.border-strong}'
    current-pulse: '{components.motion.duration-current}'
    progress-motion: '{components.motion.duration-slow} cubic-bezier(.16,1,.3,1)'
  stage-node-done:
    size: '20px'
    background: '{colors.accent}'
    icon: '{colors.accent-contrast}'
    radius: '{rounded.full}'
  stage-node-current:
    size: '20px'
    background: 'transparent'
    border: '2px solid {colors.accent-strong}'
    inner-dot: '6px {colors.accent-strong}'
    halo: '0 0 0 4px color-mix(in srgb, {colors.accent} 10%, transparent), 0 0 22px color-mix(in srgb, {colors.accent} 45%, transparent)'
  stage-node-next:
    size: '20px'
    background: '{colors.bg-elevated}'
    border: '1.5px solid {colors.border-strong}'
    radius: '{rounded.full}'
  input:
    height: '40px'
    height-mobile: '44px'
    padding-x: '12px'
    background: '{colors.bg-elevated}'
    hover-background: 'color-mix(in srgb, {colors.text} 4%, {colors.bg-elevated})'
    border: '1px solid {colors.border-strong}'
    radius: '{rounded.sm}'
    text: '{typography.body.fontSize}'
    placeholder: '{colors.text-faint}'
    label: '{typography.label.fontSize}'
    helper: '{typography.body-sm.fontSize}'
    helper-color: '{colors.text-muted}'
    error: '{colors.danger}'
    focus: '2px solid {colors.focus}'
    focus-offset: '2px'
    disabled-opacity: '.45'
    disabled-background: '{colors.surface-muted}'
    motion: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
  textarea:
    min-height: '96px'
    height-mobile: '120px'
    padding: '12px'
    background: '{colors.bg-elevated}'
    border: '1px solid {colors.border-strong}'
    radius: '{rounded.sm}'
    text: '{typography.body.fontSize}'
    resize: 'vertical'
    focus: '2px solid {colors.focus}'
  select:
    height: '40px'
    height-mobile: '44px'
    padding-x: '12px'
    background: '{colors.bg-elevated}'
    border: '1px solid {colors.border-strong}'
    radius: '{rounded.sm}'
    chevron: '12px'
    focus: '2px solid {colors.focus}'
    disabled-opacity: '.45'
  switch:
    width: '44px'
    height: '24px'
    knob: '18px'
    track-off: '{colors.surface-muted}'
    track-off-border: '1px solid {colors.border-strong}'
    track-on: '{colors.accent-strong}'
    track-on-border: '1px solid {colors.accent-strong}'
    knob-off: '{colors.text}'
    knob-on: '{colors.accent-contrast}'
    label-gap: '{spacing.2}'
    hit-size: '44px'
    focus: '2px solid {colors.focus}'
    focus-offset: '2px'
    disabled-opacity: '.45'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  checkbox:
    size: '20px'
    hit-size: '24px'
    hit-size-mobile: '44px'
    radius: '{rounded.xs}'
    background: '{colors.bg-elevated}'
    border: '1px solid {colors.border-strong}'
    checked-background: '{colors.accent-strong}'
    checked-foreground: '{colors.accent-contrast}'
    checked-border: '1px solid {colors.accent-strong}'
    indeterminate-background: '{colors.accent-strong}'
    label-gap: '{spacing.2}'
    focus: '2px solid {colors.focus}'
    focus-offset: '2px'
    disabled-opacity: '.45'
    motion: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
  radio:
    size: '20px'
    hit-size: '24px'
    hit-size-mobile: '44px'
    background: '{colors.bg-elevated}'
    border: '1px solid {colors.border-strong}'
    checked-border: '2px solid {colors.accent-strong}'
    checked-dot: '10px {colors.accent-strong}'
    label-gap: '{spacing.2}'
    group-gap: '{spacing.3}'
    focus: '2px solid {colors.focus}'
    focus-offset: '2px'
    disabled-opacity: '.45'
    motion: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
  menu:
    min-width: '200px'
    max-width: '320px'
    padding: '4px'
    radius: '{rounded.md}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    item-height: '40px'
    item-padding-x: '{spacing.3}'
    item-radius: '{rounded.sm}'
    item-font: '{typography.body-sm.fontSize}'
    item-hover: '{colors.surface-muted}'
    danger-foreground: '{colors.danger}'
    trigger-size: '44px'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  tooltip:
    max-width: '280px'
    padding: '6px 10px'
    radius: '{rounded.xs}'
    background: '{colors.text}'
    foreground: '{colors.bg}'
    font: '{typography.body-sm.fontSize}'
    delay-show: '300ms'
    delay-hide: '100ms'
    offset: '8px'
    motion: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
  popover:
    min-width: '240px'
    max-width: '360px'
    padding: '{spacing.4}'
    radius: '{rounded.lg}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    offset: '8px'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  avatar:
    size-xs: '24px'
    size-sm: '32px'
    size: '40px'
    size-lg: '56px'
    radius: '{rounded.full}'
    background: '{colors.surface-muted}'
    foreground: '{colors.text-muted}'
    border: '1px solid {colors.border}'
    project-radius: '{rounded.sm}'
    project-background: '{colors.surface-muted}'
    project-foreground: '{colors.text}'
    font: '{typography.label.fontSize}'
    status-size: '10px'
    status-border: '2px solid {colors.surface}'
  banner:
    padding: '12px 16px'
    radius: '{rounded.md}'
    background: '{colors.surface}'
    foreground: '{colors.text}'
    border-width: '1px'
    info-border: '1px solid {colors.info}'
    info-background: 'color-mix(in srgb, {colors.info} 8%, {colors.surface})'
    warning-border: '1px solid {colors.warning}'
    warning-background: 'color-mix(in srgb, {colors.warning} 8%, {colors.surface})'
    danger-border: '1px solid {colors.danger}'
    danger-background: 'color-mix(in srgb, {colors.danger} 8%, {colors.surface})'
    success-border: '1px solid {colors.success}'
    success-background: 'color-mix(in srgb, {colors.success} 8%, {colors.surface})'
    icon: '20px'
    gap: '{spacing.2}'
    font: '{typography.body-sm.fontSize}'
    action-height: '44px'
    dismiss-size: '44px'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  tab:
    height: '40px'
    height-mobile: '44px'
    padding-x: '12px'
    gap: '{spacing.1}'
    font: '{typography.body-sm.fontSize}'
    font-weight: '500'
    active-font-weight: '600'
    inactive-color: '{colors.text-muted}'
    active-color: '{colors.text}'
    indicator: '2px solid {colors.accent-strong}'
    hover-background: '{colors.surface-muted}'
    radius: '{rounded.sm}'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  sheet:
    max-width: '{spacing.sheet-max-width}'
    close-size: '44px'
    radius-top: '{rounded.xl}'
    radius-bottom: '0'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    scrim: '{colors.overlay}'
    scrim-blur: '1.5px'
    padding: '{spacing.4}'
    handle: '36px × 4px'
    enter: '{components.motion.duration-slow} cubic-bezier(.16,1,.3,1)'
    exit: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
    reduced-motion: 'instant, no translate'
  dialog:
    max-width: '{spacing.dialog-md}'
    max-width-sm: '{spacing.dialog-sm}'
    close-size: '44px'
    radius: '{rounded.lg}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    scrim: '{colors.overlay}'
    padding: '{spacing.5}'
    enter: '{components.motion.duration-slow} cubic-bezier(.16,1,.3,1)'
    exit: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
    reduced-motion: 'instant, no scale'
  toast:
    max-width: '400px'
    close-size: '44px'
    radius: '{rounded.md}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    padding: '12px 14px'
    enter: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
    exit: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
    duration: '4000ms'
    action-duration: 'persistent'
    error-duration: 'persistent'
    role-success-info: 'status'
    role-error: 'alert'
    max-stack: '3'
    note: 'Авто-скрытие 4000 мс только для success/info без действия; тост с действием и ошибка не закрываются сами.'
  skeleton:
    background: '{colors.surface-muted}'
    border: '1px solid {colors.border-strong}'
    forced-colors: '1px solid CanvasText'
    radius: '{rounded.xs}'
    shimmer: '{components.motion.duration-shimmer} linear infinite'
    reduce: 'static surface-muted + border-strong, no shimmer'
    text-height: '12px'
    row-height: '56px'
  empty-state:
    max-width: '420px'
    padding: '{spacing.5}'
    gap: '{spacing.4}'
    orb: '40px'
    title: '{typography.h3.fontSize}'
    body: '{typography.body.fontSize}'
    body-color: '{colors.text-muted}'
    action-height: '40px'
    action-height-mobile: '44px'
    motion: 'none'
  list-row:
    min-height: '56px'
    padding: '12px 16px'
    gap: '12px'
    action-size: '44px'
    stretched-link: '::after inset 0, z-index 1'
    radius: '{rounded.md}'
    background: 'transparent'
    hover: '{colors.surface-muted}'
    divider: '1px solid {colors.border}'
    title: '{typography.body.fontSize}'
    meta: '{typography.body-sm.fontSize}'
    meta-color: '{colors.text-muted}'
    chevron: '16px'
    motion: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
  data-table:
    row-activation: 'none'
    action-size: '44px'
    row-height: '48px'
    header-height: '40px'
    cell-padding: '12px 16px'
    header-font: '{typography.label.fontSize}'
    header-color: '{colors.text-faint}'
    border: '1px solid {colors.border}'
    hover: '{colors.surface-muted}'
    numeric-font: '{typography.mono-sm.fontSize}'
    breakpoint-card: '767px'
    sort-focus: '2px solid {colors.focus}'
  data-table-card:
    padding: '{spacing.4}'
    radius: '{rounded.md}'
    gap: '{spacing.2}'
    title: '{typography.body.fontSize}'
    label: '{typography.label.fontSize}'
    label-color: '{colors.text-faint}'
    action-height: '44px'
  command-palette:
    width: '640px'
    top: '15vh'
    max-height: '70vh'
    radius: '{rounded.lg}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    scrim: '{colors.overlay}'
    input-height: '48px'
    row-height: '44px'
    active-background: 'color-mix(in srgb, {colors.accent} 8%, {colors.surface})'
    active-bar: '2px solid {colors.accent-strong}'
    enter: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
    exit: '{components.motion.duration-fast} cubic-bezier(.2,.7,.3,1)'
    mobile: 'full-screen search sheet, 100dvh'
  notification-bell:
    size: '40px'
    size-mobile: '44px'
    icon: '18px'
    icon-mobile: '20px'
    radius: '{rounded.sm}'
    foreground: '{colors.text-muted}'
    hover-background: '{colors.surface-muted}'
    open-background: '{colors.surface-muted}'
    open-border: '1px solid {colors.border-strong}'
    badge-height: '16px'
    badge-background: '{colors.warning}'
    badge-foreground: '{colors.bg}'
    badge-font: '{typography.mono-sm.fontSize}'
    popover-width: '360px'
    popover-radius: '{rounded.lg}'
    motion: '{components.motion.duration-base} cubic-bezier(.2,.7,.3,1)'
  plan-board:
    column-min-width: '260px'
    column-gap: '{spacing.4}'
    column-header: '{typography.label.fontSize}'
    card-padding: '{spacing.4}'
    card-radius: '{rounded.md}'
    card-gap: '{spacing.2}'
    card-border: '1px solid {colors.border}'
    card-background: '{colors.surface}'
    dependency-font: '{typography.body-sm.fontSize}'
    dependency-color: '{colors.text-muted}'
  spec-ac-list:
    gap: '{spacing.3}'
    row-padding: '{spacing.3}'
    row-radius: '{rounded.md}'
    row-border: '1px solid {colors.border}'
    id-font: '{typography.mono-sm.fontSize}'
    statement: '{typography.body.fontSize}'
    status-gap: '{spacing.2}'
    details-height: '44px'
  memory-result:
    padding: '{spacing.4}'
    radius: '{rounded.md}'
    border: '1px solid {colors.border}'
    background: '{colors.surface}'
    title: '{typography.body.fontSize}'
    meta: '{typography.body-sm.fontSize}'
    meta-color: '{colors.text-muted}'
    source-color: '{colors.accent-strong}'
    freshness-gap: '{spacing.2}'
  escalation-option:
    min-height: '56px'
    padding: '12px 16px'
    gap: '{spacing.2}'
    radius: '{rounded.md}'
    border: '1px solid {colors.border}'
    selected-border: '2px solid {colors.accent-strong}'
    selected-background: 'color-mix(in srgb, {colors.accent} 8%, {colors.surface})'
    recommended-badge: '{components.badge.mint-background}'
    hit-size: '44px'
  pwa-prompt:
    max-width: '420px'
    padding: '{spacing.4}'
    radius: '{rounded.lg}'
    background: '{colors.surface}'
    border: '1px solid {colors.border}'
    shadow: '{components.elevation.shadow-2}'
    action-height: '44px'
    dismiss-size: '44px'
  focus-ring:
    width: '2px'
    color: '{colors.focus}'
    offset: '2px'
    radius: 'object radius + 2px'
    forced-colors: 'CanvasText'
  progress-bar:
    height: '4px'
    track: '{colors.surface-muted}'
    track-border: '1px solid {colors.border-strong}'
    fill-from: '{colors.accent-strong}'
    fill-to: '{colors.accent-strong}'
    head: '8px'
    head-color: '{colors.accent-strong}'
    glow: '0 0 12px color-mix(in srgb, {colors.accent} 60%, transparent)'
    radius: '{rounded.full}'
    motion: '{components.motion.duration-slow} cubic-bezier(.16,1,.3,1)'
  week-pulse:
    height: '32px'
    bar-width: '4px'
    gap: '4px'
    bar-radius: '{rounded.full}'
    bar: '{colors.surface-muted}'
    bar-border: '1px solid {colors.border-strong}'
    bar-live: '{colors.accent-strong}'
    label: '{typography.mono-sm.fontSize}'
    motion: 'none'
---

## Brand & Style

Pulse — это «живая система»: спокойная диспетчерская, в которой видно, как намерение превращается в проверенный код. Тёмный графит, электрическая мята как единственный «живой» акцент, мягкий фиолетовый для памяти, янтарный для решений человека. Характер — точный инструмент с пульсом: интерфейс не изображает интеллект роботами, мозгами, искрами или неоном ради неона; он показывает состояние системы честно и сдержанно. Движение здесь кодирует состояние — «идёт», «прогресс», «прибыло», — и никогда не служит украшением.

Аудитория двойная: профессиональный разработчик и человек без опыта программирования. Поэтому интерфейс человеко-первый: крупные шаги, простые формулировки, статус словами; инженерная глубина — изменённые файлы, стадии, ветки, id — живёт за «Детали», в командной палитре и во вторичных вкладках. Приватность видна в точке сомнения, а не только на лендинге: рядом с приёмкой и изменёнными файлами всегда есть спокойное объяснение, что центр не видит код. Ключевая фраза бренда: «Скажите, что нужно. Получите проверенный код.» — обещание проверяемого результата, а не магии.

Утверждённая композиция — [pulse-desktop.html](mockups/pulse-desktop.html) (лендинг, «Сегодня», интент) и [pulse-mobile.html](mockups/pulse-mobile.html) (шесть кадров 390×844); плоские ключи — [pulse-dashboard.png](mockups/pulse-dashboard.png), [pulse-mobile-today.png](mockups/pulse-mobile-today.png), [pulse-mobile-intent.png](mockups/pulse-mobile-intent.png), [pulse-mobile-escalation.png](mockups/pulse-mobile-escalation.png). Моки задают анатомию и ритм; значения токенов берутся из frontmatter этого документа, а не из CSS мока. Где CSS мока расходится с контрактом (толщина волосяных линий, радиусы вне шкалы `rounded.*`, базовый кегль 14 px вместо 15), действует контракт: мок — иллюстрация направления, не источник значений. Кадр 06 `pulse-mobile.html` — настройки уведомлений (каналы, тихие часы, push), а не инбокс; инбокс `/notifications` — spine-only и собирается по таблицам состояний.

**Провенанс.** Источники — локальные файлы рабочей области; `.agile/spec.md` в gitignore и прочитана на коммите `f5006b9`, поэтому ссылки на § закреплены этим коммитом, а не «текущим» файлом. При переносе спеки в git номера § перепроверяются; моки и этот документ версионируются вместе.

**Терминология.** `FO` → «Фронт-офис»; `Intent` как единица работы → «Интент»; `intent statement` → «Намерение». Английские ключи компонентов — в таблице «Component keys» раздела Components.

**Spines win on conflict: при конфликте моков и spine-документов (`DESIGN.md`, `EXPERIENCE.md`) побеждают spine-документы; мок — иллюстрация направления.**

Тёмная тема — дефолт; светлая — не «фильтр», а полноценный режим с теми же правилами и проверенным контрастом. Светлая собрана из таблицы токенов, потому что утверждённые моки — только тёмные: светлые поверхности, тинты и тени — `[ASSUMPTION]`. Обе темы используют одну и ту же семантику цвета: мята = живое/текущее, фиолетовый = память, янтарный = решение человека, розовый = риск, голубой = данные и проверка. Живой блок лендинга в v1 **статичен**: цифры — иллюстративные, не «live», пока не одобрен публичный stats endpoint.

## Colors

Палитра — три слоя и пять смыслов. Слои: холст, приподнятая хромовая поверхность и карточка. Смыслы: живое (мята), память (фиолетовый), решение (янтарь), риск (розовый), данные (голубой). Всё остальное — нейтральные тона, которые держат тишину.

- **`bg` / `bg-elevated` / `surface` / `surface-muted`.** Холст страницы, хром верхних панелей, поверхность карточек, врезные заливки. В тёмной теме шаг тона: `#05070A → #090D12 → #0E131A → #141B24`. Иерархия в тёмной строится тоном и границей, тень — вторична. В светлой: `#F5F8FA → #FFFFFF → #FFFFFF → #EDF2F5`.
- **`surface-glass`.** Матовое стекло только для оверлеев поверх `bg` или градиента: `#FFFFFFB8` в светлой и `#FFFFFF0D` в тёмной (8-значный hex). Без `backdrop-filter` — плоская `surface`. Текст на стекле проверен: muted 6.06:1 (свет) и 8.71:1 (тьма), faint 5.00:1 и 5.33:1. **Стекло никогда не кладётся поверх `surface` или `surface-muted`** — только поверх `bg`/градиента; липкие верхняя и нижняя панели непрозрачны (`surface` / `bg-elevated`), чтобы текст под ними не терял контраст. `text-faint` на стекле допустим только в паре «стекло над `bg`»; на стекле над `surface-muted` он не используется (в тёмной — ниже 4.5:1).
- **`border` / `border-strong`.** `border` — декоративная волосяная линия, которая группирует контент и всегда дублируется тоном, отступом или тенью; она не несёт информации, без которой элемент нельзя опознать. `border-strong` — функциональная граница полей, селектов, чекбоксов и узлов «next»; исправлена до 3.61:1 в светлой и 3.33:1 в тёмной; на `surface-muted` — 3.20:1 (свет) и 3.09:1 (тёмная, композит на `surface`). Правило: ни один контрол не может быть обведён только `border`; если линия — единственный разделитель (плотная таблица, выбор, граница состояния, контур скелетона/дорожки), используется `border-strong` или тональная заливка.
- **`text` / `text-muted` / `text-faint`.** Основной текст 17.10:1 на `bg` (свет) и 17.27:1 (тьма), на `surface` — 18.24:1 и 15.96:1, на `surface-muted` — 16.17:1 и 14.83:1 (активная навигация). `text-muted` — пояснения и метаданные (5.79:1 / 9.46:1; на `surface-muted` — 5.48:1 / 8.13:1). `text-faint` — третичные подписи, время, служебные метки (4.78:1 / 5.79:1); никогда не используется для действий и не заменяет `text-muted` в смысловых фразах.
- **`accent`.** Электрическая мята — единственный «живой» цвет: текущий узел стадии, live-точка, primary-кнопка, ореол. В тёмной это `#4FF0C2` (14.00:1 на `bg`), в светлой — `#0E9F7E` (3.14:1 на `bg`; 3.34:1 на `surface` — хватает для заливок, точек и колец (3:1), но **не для обычного текста** с порогом 4.5:1; для текста — `accent-strong`). На `surface-muted` акцент как индикатор даёт 2.97:1 в светлой и не применяется: там только `accent-strong`.
- **`accent-strong`.** Тексто-безопасная мята и подложка: ссылки, активные подписи вкладок и текста, иконка и 2 px полоса активной навигации, текст бейджей, старт и конец градиента прогресса на `surface-muted`. В светлой `#0B7A5E` даёт 5.30:1 на `surface` и 4.70:1 на `surface-muted`, в тёмной `#1FCBA0` — 8.97:1 и 8.34:1. Если нужен смысл «мята» в small-text или индикаторе на врезной заливке, используется только он.
- **`accent-contrast`.** Цвет подписи на мятной заливке — `#04120E` в обеих темах (5.72:1 на светлой мятной заливке, 13.27:1 на тёмной). Это фирменная подпись Pulse: тёмные чернила на электрической мяте. Пользовательский пузырь чата — **сплошной** `accent` с `accent-contrast`, без прозрачности. Белый на акценте запрещён (3.34:1).
- **`info`.** Голубой данных: стадия «План», проверка, ссылки на доказательства, информационные тосты. `#0B6FA4` 5.15:1 (свет) и `#56D8F2` 12.01:1 (тьма).
- **`memory`.** Фиолетовый памяти: решения, правила проекта, присутствие фронт-офиса, стадия «Критик». `#6A4FD1` 5.39:1 и `#A995FF` 8.10:1.
- **`warning`.** Янтарь решения: эскалация, «ждёт вас», рекомендация, приёмка. `#9A5B00` 5.09:1 и `#F2B35E` 10.93:1. Янтарь значит «нужен человек», а не «ошибка».
- **`danger`.** Розовый риск: упавший гейт, ошибка, деструктивное действие. `#B3261E` 6.13:1 и `#FF7C90` 8.20:1. Только для реального риска, не для «нет данных».
- **`success`.** Принято и проверено: `#12734A` 5.50:1 и `#4FF0C2` 14.00:1. В тёмной совпадает с акцентом намеренно: успех — это жизнь.
- **`focus`.** Только кольцо фокуса: `#0C9777` (3.45:1 на `bg`, 3.68:1 на `surface`, 3.26:1 на `surface-muted` — порог 3:1 для UI) и `#4FF0C2` (14.00:1). Значение чуть глубже акцента: контраст к `surface-muted` был 2.97:1 и не проходил 3:1.
- **`overlay`.** Затемнение под модальными слоями: `#0C16208C` (свет) / `#000000A6` (тьма), 8-значный hex. Текст на нём не размещается.

Производные тинты и границы считаются `color-mix()` от токенов, а не литералами; `[ASSUMPTION]` — `color-mix()` доступен в целевых браузерах, fallback — плоская `surface`.

### Theme resolution

Все цветовые токены без суффикса — **светлая база**; значение токена с твином `-dark` подставляется вместо базового в тёмной теме. Твин заводится только там, где значение отличается; `accent-contrast` — единственный токен без твина и работает в обеих темах. Компонентные токены ссылаются только на базовые имена (`{colors.surface}`, `{colors.accent}`, `{colors.border-strong}`); резолвер темы сам подставляет `-dark`-твин, поэтому в компонентах нет ссылок с суффиксом `-dark`. Дефолт продукта — тёмная тема: при старте выбирается тёмная ветка (`[data-theme="dark"]`), светлая — `[data-theme="light"]`, «Системная» следует `prefers-color-scheme`. Тема не дублируется в компонентах: темизация — одна точка подстановки, поэтому компонентные токены остаются однозначными для механического извлечения.

### Stage semantics

Цвет стадии — это подсказка, а не носитель статуса: рядом всегда есть слово и `aria`-метка.

| Стадия | current | done |
|---|---|---|
| Приём | `accent` | `accent` |
| Спека | `accent` | `accent` |
| Критик | `memory` | `accent` |
| План | `info` | `accent` |
| Исполнение | `accent` + живой пульс | `accent` |
| Проверка | `info` | `accent` |
| Приёмка | `warning` | `accent` |

Ожидающие узлы и неактивные состояния — `border-strong` / `text-faint`. Комбинации «мята + фиолетовый + голубой» в одной строке допустимы только как семь узлов рельса; в остальном на один блок — не больше двух смысловых цветов.

### Contrast: key pairs, both themes

Порог: 4.5:1 для обычного текста, 3:1 для крупного текста (≥24 px или ≥18.66 px bold) и для UI-границ, колец и иконок. Для токенов с альфой (8-значный hex) и композитов указано фактическое соотношение после композитинга на той поверхности, где токен реально лежит (`border` — на `surface`, `surface-glass` — на `bg`, худший случай), а не «сырое» значение. Строки ниже с пометкой «active nav», «skeleton/track», «badge on tint», «solid bubble» — новые пары композитов, добавленные вместе с правилами.

| Пара | Порог | Светлая тема | Тёмная тема | Итог |
|---|---:|---|---|---|
| `text` / `bg` | 4.5 | `#0C1620` на `#F5F8FA` — **17.10** | `#E8EEF5` на `#05070A` — **17.27** | проходит |
| `text-muted` / `bg` | 4.5 | `#55636F` на `#F5F8FA` — **5.79** | `#A6B3C2` на `#05070A` — **9.46** | проходит |
| `text` / `surface` | 4.5 | `#0C1620` на `#FFFFFF` — **18.24** | `#E8EEF5` на `#0E131A` — **15.96** | проходит |
| `text-faint` / `bg` | 4.5 | `#62707B` на `#F5F8FA` — **4.78** | `#7C8B9C` на `#05070A` — **5.79** | проходит (значение исправлено) |
| `accent-contrast` / `accent` | 4.5 | `#04120E` на `#0E9F7E` — **5.72** | `#04120E` на `#4FF0C2` — **13.27** | проходит (значение исправлено) |
| `accent-strong` / `surface` (текст) | 4.5 | `#0B7A5E` на `#FFFFFF` — **5.30** | `#1FCBA0` на `#0E131A` — **8.97** | проходит |
| `danger` / `bg` | 4.5 | `#B3261E` на `#F5F8FA` — **6.13** | `#FF7C90` на `#05070A` — **8.20** | проходит |
| `warning` / `bg` | 4.5 | `#9A5B00` на `#F5F8FA` — **5.09** | `#F2B35E` на `#05070A` — **10.93** | проходит |
| `info` / `bg` | 4.5 | `#0B6FA4` на `#F5F8FA` — **5.15** | `#56D8F2` на `#05070A` — **12.01** | проходит |
| `memory` / `bg` | 4.5 | `#6A4FD1` на `#F5F8FA` — **5.39** | `#A995FF` на `#05070A` — **8.10** | проходит |
| `success` / `bg` | 4.5 | `#12734A` на `#F5F8FA` — **5.50** | `#4FF0C2` на `#05070A` — **14.00** | проходит |
| `focus` / `bg` (кольцо) | 3.0 | `#0C9777` на `#F5F8FA` — **3.45** | `#4FF0C2` на `#05070A` — **14.00** | проходит (значение исправлено) |
| `focus` / `surface-muted` (кольцо) | 3.0 | `#0C9777` на `#EDF2F5` — **3.26** | `#4FF0C2` на `#141B24` — **12.03** | проходит |
| `accent` / `surface` (UI: кольцо, точка, заливка) | 3.0 | `#0E9F7E` на `#FFFFFF` — **3.34** | `#4FF0C2` на `#0E131A` — **12.94** | проходит |
| `accent` / `surface` (как текст) | 4.5 | `#0E9F7E` на `#FFFFFF` — **3.34** | `#4FF0C2` на `#0E131A` — **12.94** | **не проходит в светлой** — для текста только `accent-strong` (5.30) |
| `border` / `surface` | 3.0 | `#D8E1E8` на `#FFFFFF` — **1.32** | `#24282F` (композит) на `#0E131A` — **1.26** | **не проходит 3:1 — намеренно**: декоративная линия, 1.4.11 не применяется; для контролов — `border-strong` |
| `border-strong` / `surface` | 3.0 | `#788997` на `#FFFFFF` — **3.61** | `#65686C` (композит) на `#0E131A` — **3.33** | проходит (значение исправлено) |
| `text-muted` / `surface-glass` | 4.5 | композит `#FCFDFE` — **6.06** | композит `#121316` — **8.71** | проходит |
| `text-faint` / `surface-glass` | 4.5 | композит `#FCFDFE` — **5.00** | композит `#121316` — **5.33** | проходит |
| `accent` / `bg` (UI: кольцо, точка, заливка) | 3.0 | `#0E9F7E` на `#F5F8FA` — **3.14** | `#4FF0C2` на `#05070A` — **14.00** | проходит (свет — впритык к 3:1, значение исправлено) |
| `accent` / `surface-muted` (UI) | 3.0 | `#0E9F7E` на `#EDF2F5` — **2.97** | `#4FF0C2` на `#141B24` — **12.03** | **не проходит в светлой** — на `surface-muted` только `accent-strong` |
| `accent-strong` / `surface-muted` (текст, иконка, 2 px индикатор) | 4.5 | `#0B7A5E` на `#EDF2F5` — **4.70** | `#1FCBA0` на `#141B24` — **8.34** | проходит (новая пара: active nav, tab indicator, progress fill) |
| `text` / `surface-muted` (active nav label) | 4.5 | `#0C1620` на `#EDF2F5` — **16.17** | `#E8EEF5` на `#141B24` — **14.83** | проходит (новая пара) |
| `border-strong` / `surface-muted` (skeleton/track outline) | 3.0 | `#788997` на `#EDF2F5` — **3.20** | `#65686C` (композит) на `#141B24` — **3.09** | проходит (новая пара; значение исправлено) |
| `text-muted` / `surface-muted` (badge on tinted card) | 4.5 | `#55636F` на `#EDF2F5` — **5.48** | `#A6B3C2` на `#141B24` — **8.13** | проходит (нейтральный бейдж на 8% тинте; семантический текст на тинте запрещён) |
| `accent-contrast` / `accent` (solid user bubble) | 4.5 | `#04120E` на `#0E9F7E` — **5.72** | `#04120E` на `#4FF0C2` — **13.27** | проходит (пузырь без прозрачности; та же пара, что primary) |

Таблица — контрастный annex AA-доказательств: при изменении любого цветового токена пересчитываются все строки, а не только затронутая; новые пары композитов добавляются вместе с правилом, которое их вводит.

### Contrast: fixes and rationale

Изменения внесены только там, где пара не проходила порог; визуальный характер Pulse при этом сохранён.

1. **`accent-contrast` (светлая): `#FFFFFF` → `#04120E`.** Белая подпись на светло-мятной заливке `#0E9F7E` давала 3.34:1 — ниже 4.5:1. Тёмные чернила дают 5.72:1 и заодно закрепляют фирменную подпись «тёмное на мяте» в обеих темах. Следствия: primary-кнопка всегда с тёмной подписью; hover/active — `brightness(1.06)` / `brightness(.94)` (контраст подписи остаётся ≥5.08:1), а не заливка `accent-strong` (3.61:1 — запрещено).
2. **`text-faint` (светлая): `#7C8A96` → `#62707B`.** 3.32:1 на `bg` — ниже 4.5:1, а токен используется для времени и служебных подписей 12–13 px. Новое значение 4.78:1; иерархия с `text-muted` поддерживается размером и весом, а не только цветом.
3. **`border-strong` (светлая): `#A9B8C4` → `#788997`.** 2.03:1 на белом — ниже 3:1. Это граница полей и контролов, поэтому она обязана читаться; теперь 3.61:1 на белом и 3.20:1 на `surface-muted` — с запасом к 3:1 при сохранении волосяной `border` для карточек.
4. **`border-strong` (тёмная): `#FFFFFF17` → `#FFFFFF5C` (8-значный hex вместо `rgba(255,255,255,.36)`).** До усиления композит давал 1.60:1; после — 3.33:1 на `surface` и 3.09:1 на `surface-muted`. Визуальный вес карточек не изменился: их рисует `border` (`#FFFFFF17`), а не `border-strong`.
5. **`focus` (светлая): `#0E9F7E` → `#0C9777`.** На `surface-muted` кольцо давало 2.97:1 — ниже 3:1, а фокус на вторичных кнопках и строках таблицы может оказаться именно на этой поверхности. Новое значение: 3.26:1 на `surface-muted`, 3.45:1 на `bg`, 3.68:1 на `surface`.
6. **`border` (обе темы) оставлен без изменений.** 1.32:1 / 1.26:1 — сознательно: по WCAG 2.2 SC 1.4.11 декоративные разделители, которые не являются единственным носителем информации, не требуют 3:1. Насильное затемнение превратило бы каждую карточку в тяжёлый контур и разрушило утверждённую поверхность. Функциональные границы рисуются `border-strong` (3.61:1), и тест «ни один контрол не обведён только `border`» проверяется на ревью.
7. **Композиты, добавленные вместе с правилами.** Пользовательский пузырь — сплошной `accent` (5.72:1 / 13.27:1), без прозрачности. Активная навигация — `surface-muted` + `text` (16.17:1 / 14.83:1) + `accent-strong` иконка/полоса (4.70:1 / 8.34:1); полупрозрачная акцентная заливка запрещена. Скелетон и дорожка рельса — заливка `surface-muted` + контур 1 px `border-strong` (3.61:1 / 3.33:1; на `surface-muted` — 3.20:1 / 3.09:1). Бейдж внутри 8% тинта — нейтральный `text-muted` на `surface-muted` (5.48:1 / 8.13:1) плюс смысловая точка; семантический текст на тинте (warning 4.44:1 в светлой) запрещён. Стекло — только над `bg`/градиентом; липкие панели непрозрачны.

Дополнительно: отключённые элементы освобождены от 4.5:1 по 1.4.3, но обязаны оставаться узнаваемыми (opacity `.45` + `cursor:not-allowed` + текстовый статус). Крупный текст (display/h1) и так проходит 4.5:1; порог 3:1 для него не используется как разрешение на серый текст.

## Typography

Шрифты: **Inter** (локальный, без сетевых запросов) с фолбэком `"Segoe UI", system-ui, sans-serif`; **JetBrains Mono** (локальный) с фолбэком `ui-monospace, monospace`. Оба поддерживают кириллицу; EN-локализация не меняет стек. Числа, таймеры, id, ветки, +/− строк и счётчики — только моно с `font-variant-numeric: tabular-nums`, чтобы цифры не «прыгали» при живом обновлении.

| Роль | Размер / строка / вес / трекинг | Шрифт | Где |
|---|---|---|---|
| `display` | 48 / 1.05 / 700 / −0.03em | sans | Лендинг, только ≥768 px; на телефоне — `h1` |
| `h1` | 32 / 1.15 / 600 / −0.025em | sans | Заголовки страниц, заголовок интента на десктопе |
| `h2` | 24 / 1.25 / 600 / −0.02em | sans | Секции, диалоги, заголовок интента на телефоне |
| `h3` | 18 / 1.35 / 600 / −0.01em | sans | Карточки, подсекции, пустые состояния |
| `body` | 15 / 1.55 / 400 | sans | Основной текст, формулировки, тела диалогов, поля |
| `body-sm` | 13 / 1.5 / 400 | sans | Метаданные, таблицы, подписи опций, тексты тостов |
| `label` | 11 / 1.3 / 600 / 0.04em | mono | UPPERCASE-надписи секций, заголовки таблиц, бейджи |
| `mono-sm` | 12 / 1.4 / 400 | mono | Время, счётчики, id, ветки, diff, короткие коды |

Правила:

- **Кегль 15 px — база продукта** (в моке 14 px для плотности; контракт повышает до 15). Уменьшение — только до `body-sm` 13. **Ниже 11 px текста нет**: микротекст мока 8.5–10.5 px заменён на `label` 11 и `mono-sm` 12. Это проверяемо по CSS: ни один `font-size` не меньше 11 px, кроме иконочных глифов.
- **`label` — не для фраз.** Только служебные надписи, всегда UPPERCASE и с трекингом `0.04em`; никогда не целые предложения и не русские слова в нижнем регистре «для красоты».
- **Отрицательный трекинг — только у display/h1/h2** (−0.03…−0.02em). Body и body-sm — `0`; моно — `0` и tabular-nums.
- **Заголовок стремится к двум строкам**: включаем `text-wrap: balance`; длинный заголовок переносится, кегль автоматически не уменьшается (уменьшение — отдельное решение дизайнера).
- **Курсив не используется**; акценты — весом, цветом и размером. Подчёркивание — только у ссылок в прозе, не у кнопок.
- **RU/EN толерантность.** EN длиннее на 20–30%: кнопки, табы и бейджи тянутся по контенту, `min-width` — 88 px; обрезка многоточием допустима только в списках и заголовках с `title`/`aria-label`.
- **Числа не переводятся и не склоняются**: «+186 / −24», «02:14», «4 из 7» — моно; подписи вокруг — sans.

Адаптив: `display` — только ≥768; на 390 px лендинг использует `h1` (32). Заголовок интента: `h1` (32) на десктопе и `h2` (24) на телефоне, семантика остаётся `h1`. Размеры в макете 21–28 px приводятся к шкале 24/32; это осознанное укрупнение ради читаемости.

## Layout & Spacing

Шкала: **4 / 8 / 12 / 16 / 24 / 32 / 48 / 64**. Значения вне шкалы запрещены (кроме размеров, заданных токенами: сайдбар 240, рельс 72, нижний бар 64 (+20 safe-area = 84), правая колонка 340, фронт-офис 420, переключатель проекта 320, диалоги 400/560, лист 560, контент 1200). Шаг 4 — между иконкой и подписью, 8 — внутри инлайн-групп и узлов рельса, 12 — внутренние отступы контролов и плотные списки, 16 — мобильные карточки и строки списка, 24 — карточки на десктопе и секционные интервалы, 32 — блоки страницы, 48 — крупные секции, 64 — вертикальный ритм лендинга.

| Токен | Значение | Где |
|---|---|---|
| `spacing.page-gutter-desktop` | 40 px | Боковые поля рабочей области ≥1200 |
| `spacing.page-gutter-tablet` | 24 px | 768–1199 |
| `spacing.page-gutter-mobile` | 16 px | 0–767; контент 358 px при экране 390 |
| `spacing.sidebar-width` | 240 px | Десктопный сайдбар |
| `spacing.rail-width` | 72 px | Планшетный иконочный рельс |
| `spacing.right-rail-width` | 340 px | Правая колонка интента/«Сегодня» ≥1200 |
| `spacing.top-bar-height` | 56 px | Липкая верхняя панель, все breakpoint |
| `spacing.bottom-bar-height` | 64 px | Мобильный бар из 5 слотов, без safe-area |
| `spacing.bottom-bar-safe-inset` | 20 px | Home indicator, который добавляется к бару |
| `spacing.bottom-bar-height-safe` | 84 px | Тот же бар вместе с 20 px inset (64 + 20); уже включает вставку |
| `spacing.front-office-width` | 420 px | Шторка фронт-офиса на ≥768 |
| `spacing.project-switcher-width` | 320 px | Поповер переключателя проектов на десктопе |
| `spacing.dialog-sm` | 400 px | Малый диалог подтверждения |
| `spacing.dialog-md` | 560 px | Диалог ответа и остальные диалоги |
| `spacing.sheet-max-width` | 560 px | Нижний лист на телефоне |
| `spacing.touch-target` | 44 px | Минимальная тач-цель на телефоне |
| `spacing.content-max-width` | 1200 px | Максимальная ширина контента |

**Сетка и брейкпоинты.** `[ASSUMPTION]` Мобайл 0–767 (одна колонка, нижний бар 64 + safe-area, на iPhone с home indicator — 84), планшет 768–1199 (рельс 72, одна колонка, правая колонка уходит под основной контент), десктоп ≥1200 (сайдбар 240 + рабочая область, максимум контента 1200, правая колонка 340 на интенте и «Сегодня»). Гуттеры 40/24/16. На 390 px ширина контента 358 px, горизонтального скролла нет ни на одном экране — это приёмочный тест.

Вертикальный ритм: заголовок страницы → 24 до первого блока; секции → 32; карточки внутри секции → 16 (мобайл) / 24 (десктоп); строки списка разделяются `border`, а не отступами. Карточка: padding 16 на телефоне, 24 на десктопе; вложенный элемент получает радиус на 4 меньше родительского и отступ не меньше 8.

Верхняя панель — 56 px `[ASSUMPTION]`, липкая; на телефоне — 56 px с safe-area сверху в PWA. Нижний бар — 64 px без вставки; `bottom-bar-height-safe` = 84 px **уже включает** 20 px home indicator, поэтому его не складывают с `bottom-bar-height` и inset — для конкретного устройства выбирается один токен. Экран детали заменяет бар строкой «назад» и липкой primary-полосой (52 px + 16 px отступа + safe-area). **Фокус не перекрывается липкими зонами:** `scroll-padding-top` = `top-bar-height` + `env(safe-area-inset-top)` + 2 px на кольцо, `scroll-padding-bottom` = высота липкой полосы + 16 px; это проверяется клавиатурным проходом и тестом `getBoundingClientRect().top >= headerHeight`.

Правила: отступы только из шкалы; не «оптический» 5/7/10 px. Любая группа из двух и более элементов использует gap, а не margin-хаки. Кнопки и поля на телефоне — не ниже 44 px; иконка 16 px может жить в обёртке 44×44. **Контролы задаются `min-height`, а не `height`**; подписи, табы, бейджи и кнопки не получают `overflow: hidden`, поэтому при 200% текста и пользовательских text-spacing настройках (line-height 1.5×, letter-spacing .12em, word-spacing .16em) подпись переносится, а не обрезается. Текст не обрезается фиксированной высотой: растим блок, переносим максимум две строки. RU/EN проверяются на реальном контенте, а не на «Lorem».

## Elevation & Depth

Глубина в Pulse — это тон, граница и редкая тень; свечение принадлежит только живому. В тёмной теме карточка отделяется от холста тоном (`surface` на `bg-elevated`/`bg`) и волосяной границей; тень почти невидима и нужна лишь для «отрыва» оверлеев. В светлой — мягкая рассеянная тень задаёт карточке физичность, но иерархия всё равно держится на тоне и границе.

- **`shadow-1`** (карточки): светлая — `0 1px 2px rgba(12,22,32,.06), 0 8px 24px -18px rgba(12,22,32,.28)`; тёмная — `inset 0 1px 0 rgba(255,255,255,.04), 0 24px 48px -44px rgba(0,0,0,.9)`.
- **`shadow-2`** (sheet, dialog, toast, палитра): светлая — `0 2px 4px rgba(12,22,32,.08), 0 24px 64px -24px rgba(12,22,32,.35)`; тёмная — `0 40px 120px -32px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06)`.
- **`glow-live`** (только живое): светлая — `0 0 40px -24px rgba(14,159,126,.35)`; тёмная — `0 0 60px -30px rgba(79,240,194,.45)`. Носители: текущий узел, live-карточка, орб, голова прогресса, primary-кнопка при hover. Статичные панели, навигация и заголовки свечения не получают.
- **`glass-blur`** = 14 px, `saturate(1.1)`: только `panel-glass` и оверлеи **поверх `bg` или градиента**. При `prefers-reduced-transparency: reduce` или отсутствии `backdrop-filter` — плоская `surface` без размытия. Стекло никогда не кладётся поверх `surface` или `surface-muted` (в тёмной `text-faint` на стекле над `surface-muted` уходит ниже 4.5:1); липкие верхняя и нижняя панели **непрозрачны** (`surface` / `bg-elevated`), потому что под ними прокручивается контент.

Слои (сверху вниз): tooltip 60 → command palette 50 → toast 40 → dialog 30 → sheet 21 + scrim 20 → popover 15 → sticky bars 10 → контент 0. Один слой — одна тень; не комбинируем тяжёлую тень и тяжёлую границу. Тень не используется для обозначения статуса; статус — слово, точка, цвет. Внутренний highlight (`inset 0 1px 0 rgba(255,255,255,…)`) — часть поверхности, а не отдельная тень, и не заменяет границу.

## Shapes

Форма намеренно мягкая и «инструментальная»: достаточно скруглений, чтобы интерфейс был спокойным, но не «пузырчатым». Утверждённая шкала: **xs 6, sm 10, md 14, lg 18, xl 24, full 999** — других радиусов нет. Любое значение вне шкалы (включая радиусы старых моков) в контракт не входит; сопоставление мока со шкалой — миграционная заметка, а не значение токена.

| Токен | Значение | Носители |
|---|---|---|
| `rounded.xs` | 6 px | скелетоны, мини-чипы, врезные плашки |
| `rounded.sm` | 10 px | поля, селекты, кнопки sm/md, иконочные кнопки, табы |
| `rounded.md` | 14 px | крупные кнопки, панели, тосты, карточки на телефоне, строки палитры |
| `rounded.lg` | 18 px | карточки, диалоги, палитра, поповер |
| `rounded.xl` | 24 px | верх sheet, крупные оверлеи |
| `rounded.full` | 999 px | бейджи, статус-точки, аватары, орб, сегменты рельса |

Правила: один объект — один радиус; вложенный элемент получает радиус родителя минус 4 (18 → 14, 14 → 10), но не меньше `xs`. Круги — только для статус-точек, аватаров и орба; сегменты компактного рельса — пилюли `full`, а не круги. Аватар — круг `{rounded.full}`, проект-аватар — квадрат `{components.avatar.project-radius}` (`rounded.sm`). Кольцо фокуса повторяет радиус объекта + 2 px offset. Срез углов, «стикеры» и разные радиусы у одной карточки запрещены. Скругление не кодирует состояние: нажатая кнопка меняет цвет/тень, а не форму. Sheet скругляется только сверху (`xl`), низ уходит за экран. Иконки рисуются по сетке 24 с толщиной штриха 1.7; скругления концов `round`.

## Components

Общие правила для всех компонентов ниже:

- **Состояния.** `default`, `hover`, `active`, `focus-visible`, `disabled`, `loading` — обязательный словарь. Где состояние неприменимо (например, у статус-точки), это сказано явно. `loading` не заменяет `disabled`: элемент остаётся в потоке, `aria-busy="true"`, повторный клик игнорируется.
- **Фокус.** 2 px `{colors.focus}`, offset 2 px, радиус объекта + 2; только `:focus-visible`; никогда не убирается. В `forced-colors` — `outline: 2px solid CanvasText`. Кольцо проверено на тинтованных поверхностях: минимум 3.26:1 (свет), 11.56:1 (тьма); для пользовательских тем контраст перепроверяется `[ASSUMPTION]`.
- **Размеры и текст.** Контролы используют `min-height`, а не жёсткий `height`; подписи, табы, бейджи и кнопки не получают `overflow: hidden`; при 200% текста и пользовательских text-spacing настройках подпись переносится, а не обрезается. Токены — единственный источник значений: проза компонентов ссылается на `{components.*}` / `{spacing.*}`, а не повторяет пиксели.
- **Движение.** Один источник таймингов — таблица **Motion** ниже; компоненты и EXPERIENCE ссылаются на неё, а не повторяют значения.
- **Доступность.** Все интерактивные элементы доступны с клавиатуры, имеют имя, видимый фокус, тач-цель ≥44 px на телефоне. Статус никогда не передаётся только цветом. Иконки без текста — с `aria-label`. Ошибки озвучиваются через `aria-live` и связаны с полем. RU/EN-строки не обрезаются. Эмодзи как иконки запрещены.

**Права действий.** Меню раннера и настройки проекта не изобретают RBAC: переименование, удаление, ротация и отзыв токена — owner/admin; настройки проекта — owner; управление пользователями и организацией — Pocket ID, без поверхности в продукте. Полная матрица «действие × роль» живёт в EXPERIENCE (RBAC).

### Motion

Единственный источник таймингов — таблица ниже; компонентные токены и EXPERIENCE ссылаются на неё, а не повторяют значения. Easing: `cubic-bezier(.2,.7,.3,1)` — стандарт, `cubic-bezier(.16,1,.3,1)` — вход крупных слоёв. При `prefers-reduced-motion: reduce` все переходы — `0.001ms`, пульс/шиммер/дрейф выключены, состояние остаётся читаемым статически (цвет + форма + текст). Пульсы — ambient-движение 3.1–4.4 s и всегда дублируются текстом; Settings → «Анимация» (persisted) выключает орб и ambient-пульсы, лендинг показывает орб статичным, пока анимация не включена. Статусные пульсы признаны essential и остаются при включённой анимации.

| Класс | Токен | Значение | Где |
|---|---|---|---|
| fast | `{components.motion.duration-fast}` | 120 ms | hover/press, вход тултипа, выход тоста/диалога |
| base | `{components.motion.duration-base}` | 200 ms | табы, поповеры, тосты, палитра, меню |
| slow | `{components.motion.duration-slow}` | 320 ms | sheet, dialog, стадийный рельс, прогресс |
| shimmer | `{components.motion.duration-shimmer}` | 2400 ms | скелетоны, indeterminate progress |
| live pulse | `{components.motion.duration-pulse-live}` | 3100 ms | статус-точка live, current-узел рельса |
| wait pulse | `{components.motion.duration-pulse-wait}` | 3600 ms | статус-точка wait |
| memory pulse | `{components.motion.duration-pulse-memory}` | 3800 ms | статус-точка memory |
| orb pulse | `{components.motion.duration-orb}` | 4400 ms | орб присутствия (декоративный, выключается) |

### Component keys

Один компонент — один английский ключ; русские названия в EXPERIENCE маппятся на него.

| English key | Русское название |
|---|---|
| `logo` / `orb` | Логотип / орб |
| `nav-item` | Пункт навигации |
| `breadcrumbs` | Хлебные крошки |
| `project-switcher` | Переключатель проекта |
| `card` | Карточка |
| `panel-glass` | Стеклянная панель |
| `button` | Кнопка |
| `badge` / `status-dot` | Бейдж / статус-точка |
| `stage-rail` | Стадийный рельс |
| `progress-bar` / `week-pulse` | Прогресс-бар / недельный пульс |
| `input` / `textarea` / `select` | Поле / многострочное поле / селект |
| `switch` / `checkbox` / `radio` | Переключатель / чекбокс / радио |
| `menu` / `tooltip` / `popover` | Меню / подсказка / поповер |
| `avatar` | Аватар |
| `banner` | Баннер / предупреждение |
| `tabs` | Вкладки |
| `list-row` / `data-table` | Строка списка / таблица данных |
| `sheet` / `dialog` | Нижний лист / диалог |
| `toast` / `skeleton` / `empty-state` | Тост / скелетон / пустое состояние |
| `command-palette` | Командная палитра |
| `notification-bell` | Колокол |
| `front-office` / `plan-board` / `spec-ac-list` / `memory-result` / `escalation-option` / `pwa-prompt` | Композиции (см. Compositions) |

### Logo and orb

**Анатомия.** Вордмарк `intentra` — строчными, Inter 600, трекинг −0.03em, высота `{components.logo.wordmark-size}` (`{components.logo.wordmark-size-sm}` в компактном хедере). Марк — SVG 24×24: внешнее кольцо `cx=12 cy=12 r=9.2`, stroke 1.2, `stroke-opacity=.35`; внутреннее кольцо `r=5.2`, stroke 1.5; ядро `r=1.9`, заливка `currentColor`. Всё монохромно через `currentColor`, без растровых ассетов. Орб (присутствие) — круг `{components.orb.size}` (`{components.orb.size-xs}` / `{components.orb.size-md}` в вариантах): радиальный градиент с центром 36% 32% — белый `rgba(255,255,255,.95)`, `accent` (60%) на 30%, `accent-strong` (20%) на 66%, прозрачный на 70%; обводка 1 px `accent` (40%), внешнее кольцо 1 px `accent` (20%) на inset −5 px, свечение `glow-live` (22–35 px). Вордмарк — живой текст (не кривые), чтобы масштаб и RU/EN не ломались. Вордмарк и марк — ссылка на главную с `aria-label="Intentra — на главную"`; SVG `aria-hidden`. **Clear-space** — половина высоты марка (12 px при 24 px) со всех сторон; минимальная высота марка — 16 px, ниже 16 px показываем только марк без вордмарка.

**Размеры.** Марк `{components.logo.mark-size}` (`{components.logo.mark-size-sm}` sm), вордмарк `{components.logo.wordmark-size}` (`{components.logo.wordmark-size-sm}` sm); орб `{components.orb.size-xs}` / `{components.orb.size}` / `{components.orb.size-md}`. **Состояния.** Статичный логотип; hover ссылки — только цвет вордмарка до `{colors.text}` (`{components.motion.duration-base}`), марк не анимируется; active/focus — на ссылке, disabled/loading не применяются. **Движение.** Орб пульсирует кольцом `{components.orb.pulse}` `ease-out`; при reduced motion или выключенной «Анимации» — статичное кольцо. **Доступность.** Контраст вордмарка = `text`; марк — декоративный (`aria-hidden`). Ролей у орба две и они не смешиваются: **декоративный орб присутствия** (`aria-hidden`, всегда рядом текст «Фронт-офис на связи») и **отдельная кнопка-триггер** с `aria-label="Открыть фронт-офис"` и тач-целью `{spacing.touch-target}`, которая может визуально содержать орб. `aria-hidden`-орб никогда не является триггером.

### Card

**Анатомия.** Поверхность `{colors.surface}`, граница 1 px `{colors.border}`, радиус `{rounded.lg}`, padding 16 (мобайл) / 24 (десктоп), `shadow-1`. Слоты: eyebrow/бейдж → заголовок `h3` → контент → футер с действиями. Тинты: live (8% `accent`), warning (8% `warning`), memory (8% `memory`) — только по смыслу, не для украшения. Бейдж внутри тинтованной карточки — нейтральный (`{components.badge.on-tint-foreground}` на `{components.badge.on-tint-background}`) плюс смысловая точка; семантический текст бейджа (`warning`, `accent-strong`) — только на `surface`/`surface-muted`. **Размеры.** Ширина по сетке; минимум 280 px; заголовок `{typography.h3.fontSize}`/600; тело `{typography.body.fontSize}`; футер `{typography.body-sm.fontSize}`. **Состояния.** Default; hover — только у кликабельной карточки: граница `color-mix(accent 24%, border)` + `shadow-1`, 200 ms, без подъёма и масштаба; active — `brightness(.99)`; focus-within — кольцо фокуса на карточке, если внутри stretched-link; disabled — не применяется (карточка не контрол); loading — скелетон внутри, `aria-busy`. **Движение.** 200 ms стандарт; reduced motion — без transitions. **Доступность.** Заголовок — реальный `h2/h3`; кликабельная карточка имеет одну ссылку (заголовок) и `::after` на всю площадь; вложенных интерактивных элементов в такой ссылке нет; фокус виден на всей карточке.

### Panel glass

**Анатомия.** `{colors.surface-glass}` + `backdrop-filter: blur(14px) saturate(1.1)`, граница 1 px `{colors.border}`, внутренний highlight, радиус `{rounded.md}`. Слоты — как у карточки. **Размеры.** Любая ширина в сетке; padding 16/24; текст 15/13. **Состояния.** Статичная панель; hover/focus — только если внутри есть интерактив (тогда фокус-кольцо на элементе, не на панели); disabled/loading — не применяются. **Движение.** Нет; reduced motion не влияет. **Доступность.** Только над `bg`/градиентом, никогда над `surface`/`surface-muted` и никогда под липкими панелями (они непрозрачны); при `prefers-reduced-transparency` и без `backdrop-filter` — `{colors.surface}`; контраст текста на стекле проверен (muted ≥6.06:1, faint ≥5.00:1), `text-faint` на стекле над `surface-muted` запрещён (в тёмной — ниже 4.5:1).

### Buttons

**Анатомия.** Контейнер `inline-flex`, gap 8, иконка 16, подпись `body-sm` 13/600; `primary` — заливка `{colors.accent}`, подпись `{colors.accent-contrast}`, внутренний highlight; `secondary` — `surface-muted` + граница `border-strong`, подпись `text`; `ghost` — прозрачный, подпись `text`, hover `surface-muted`; `danger` — заливка `{colors.danger}`, подпись `{colors.bg}` (6.13:1 свет / 8.20:1 тьма); `memory` — заливка `{colors.memory}`, подпись `{colors.bg}`. **Размеры.** sm `{components.button-primary.height-sm}`, md `{components.button-primary.height}`, lg `{components.button-primary.height-lg}` (десктоп); на телефоне `{components.button-primary.height-mobile}` / `{components.button-primary.height-lg-mobile}`; padding-x `{components.button-primary.padding-x}`; радиус `{components.button-primary.radius}` (md) / `{components.button-primary.radius-lg}` (lg). Иконка-кнопка: 36 px визуально, `{spacing.touch-target}` зона нажатия; на телефоне 44/44. Все варианты (`secondary`, `ghost`, `danger`, `memory`) объявляют `inherits: button-primary` и наследуют типографику `{components.button-primary.font-size}`/`{components.button-primary.font-weight}`, loading-дугу и motion `{components.button-primary.motion}`; переопределяют только заливку, подпись, границу и hover/active. **Состояния.** hover — `brightness(1.06)` (primary/danger/memory), фон на 6% от `text` для secondary, `surface-muted` для ghost (`[ASSUMPTION]`: отдельного hover-токена в контракте нет, подписи сохраняют ≥4.9:1); active — `brightness(.94)` + `translateY(1px)` (только filled); focus-visible — кольцо 2 px + offset 2; disabled — opacity .45, `cursor:not-allowed`, без hover; loading — ширина сохраняется, подпись остаётся, добавляется 14 px дуга 2 px цветом подписи (`currentColor`) 700 ms linear, `aria-busy`; reduced motion — статичная дуга + текст. **Движение.** 200 ms фон/граница/тень, 120 ms transform; reduced motion — 0.001 ms. **Доступность.** Высота ≥44 на телефоне; иконочная кнопка имеет `aria-label`; loading объявляется, повторный клик игнорируется; `disabled` — атрибут, а не только класс; EN/RU не обрезаются.

### Badge and status chip

**Анатомия.** Пилюля `{components.badge.radius}`, высота `{components.badge.height}` (`{components.badge.height-sm}` sm), padding-x `{components.badge.padding-x}`, текст `{components.badge.font}`/`{components.badge.font-weight}` UPPERCASE, трекинг `{components.badge.tracking}`; фон — 7% смыслового цвета поверх `surface`, граница — 1 px 22% того же цвета; нейтральный — `text-muted` на `surface-muted` с `border`. Варианты: mint (текст `accent-strong`), warning (`warning`), memory (`memory`), info (`info`), danger (`danger`), neutral (`text-muted`). Счётчик — отдельный `badge-count` высотой `{components.badge.count-height}`, min-width `{components.badge.count-min-width}` (ширина растёт по контенту), padding-x `{components.badge.count-padding-x}`, фон `{components.badge.count-background}`, текст `{components.badge.count-foreground}` (5.09/10.93:1), `{typography.mono-sm.fontSize}`; cap один для навигации и колокола — «99+» `[ASSUMPTION]`, ширина по контенту. `aria-label` включает видимую строку и состояние («Уведомления, 99+ новых»), число склоняется по RU-правилам. **Размеры.** `{components.badge.height}` / `{components.badge.height-sm}`; текст `{components.badge.font}`; иконка внутри 12. **Состояния.** Статичный бейдж; hover/focus/active/disabled/loading не применяются; статус-чип внутри кнопки наследует фокус кнопки. **Движение.** Нет; reduced motion не влияет. **Доступность.** Цвет не единственный носитель: текст бейджа называет статус; декоративные точки `aria-hidden`; минимальный контраст текста на 7% тинте — 4.83:1 (свет) / 6.79:1 (тьма). Внутри тинтованной карточки семантический текст бейджа не используется (warning на 7% бейдже поверх 8% тинта — 4.44:1 в светлой): только нейтральный `text-muted` на `surface-muted` (5.48:1 / 8.13:1) плюс смысловая точка цвета статуса.

### Status dot

**Анатомия.** Круг `{components.status-dot.size}` (`{components.status-dot.size-sm}` compact, `{components.status-dot.size-lg}` large), без границы; цвета: live `{components.status-dot.live}`, на врезной/наведённой `surface-muted` — `{components.status-dot.live-on-muted}` (акцент на muted даёт 2.97:1 в светлой и не проходит), wait `{components.status-dot.wait}`, memory `{components.status-dot.memory}`, info `{components.status-dot.info}`, idle `{components.status-dot.idle}`. Живой статус получает halo-пульс `{components.status-dot.pulse-live}` (live), `{components.status-dot.pulse-wait}` (wait), `{components.status-dot.pulse-memory}` (memory), `ease-out`; info/idle — статичны. **Размеры.** `{components.status-dot.size-sm}` / `{components.status-dot.size}` / `{components.status-dot.size-lg}`; отступ до текста 6–8. **Состояния.** default (статичный), live (пульс), idle (серый, без пульса); hover/active/focus/disabled/loading не применяются. **Движение.** Только halo; при `prefers-reduced-motion` — статичная точка без box-shadow-анимации. **Доступность.** Точка всегда `aria-hidden` и сопровождается текстом; изменение статуса объявляется через `aria-live="polite"`; никогда не единственный индикатор (правило «dot + text»).

### Stage rail

**Анатомия.** Горизонтальный `ol` из семи узлов: **Приём → Спека → Критик → План → Исполнение → Проверка → Приёмка**. Полный рельс: 7 равных колонок, дорожка `{components.stage-rail.track}` `{components.stage-rail.track-color}` + контур `{components.stage-rail.track-border}`, заливка прогресса `{components.stage-rail.progress-from} → {components.stage-rail.progress-to}`; узел `{components.stage-rail.node}`: done — заливка `{components.stage-node-done.background}` с галочкой `{components.stage-node-done.icon}`; current — прозрачный, граница `{components.stage-node-current.border}`, внутренняя точка `{components.stage-node-current.inner-dot}`, halo `{components.stage-node-current.halo}`; next — `{components.stage-node-next.size}`, фон `{components.stage-node-next.background}`, граница `{components.stage-node-next.border}`. Подписи `{components.stage-rail.label}` (done — `{colors.text-muted}`, current — `{colors.text}` 600, next — `{colors.text-faint}`), под ними `{components.stage-rail.sub}`: дата/«3 критерия»/«02:14»/«≈ 4 мин». Компактные мобильные формы: (а) сегментный рельс — 7 пилюль высотой `{components.stage-rail.compact-height}`, gap `{components.stage-rail.compact-gap}`, done — мята, current — мята + голова-точка `{components.stage-rail.node-compact}`, next — `{components.stage-rail.track-color}` + контур `{components.stage-rail.track-border}`; (б) 7 точек `{components.status-dot.size-sm}` в строке списка (current `{components.stage-rail.node-compact}` с обводкой). Обе формы всегда сопровождаются текстовой строкой «4 из 7 · Исполнение» и «дальше — Проверка». Прогресс текущей работы — `progress-bar` `{components.progress-bar.height}` с головой `{components.progress-bar.head}` и свечением. **Размеры.** Узлы `{components.stage-rail.node}` / `{components.stage-rail.node-compact}`, дорожка `{components.stage-rail.track}`, gap `{components.stage-rail.gap}`; компакт `{components.stage-rail.compact-height}`; текст `{components.stage-rail.label}` / `{components.stage-rail.sub}`. Компактные формы — [pulse-mobile-today.png](mockups/pulse-mobile-today.png) и [pulse-mobile-intent.png](mockups/pulse-mobile-intent.png). **Состояния.** done / current / next; current с `aria-current="step"`; ошибка стадии — точка `{colors.danger}` + текст «Гейт не пройден» (не только цвет); paused — current без пульса + текст «Пауза»; hover/focus — только если узел ведёт в соответствующую вкладку (подчёркивание/кольцо, зона `{spacing.touch-target}`); disabled/loading не применяются. **Движение.** Заливка `{components.stage-rail.progress-motion}`; пульс current `{components.stage-rail.current-pulse}`; опциональная «точка тока» `{components.motion.duration-pulse-wait}` — только если включена в теме, при reduced motion выключена; reduced motion — мгновенные состояния. **Доступность.** `ol/li`, у каждого узла доступное имя «Исполнение, идёт, 02:14»; `aria-current="step"`; числовой прогресс выносится в отдельный `progress-bar` с `role="progressbar"`, `aria-valuemin=1`, `aria-valuemax=7`, `aria-valuenow=4`, `aria-valuetext="4 из 7: Исполнение"` (не вешаем `progressbar` на `ol`, чтобы не потерять имена узлов); компактная форма не скрывает состояние от скринридера; смена стадии объявляется через `aria-live="polite"`; статус никогда не только цветом. Дорожка и компактные «next»-пилюли получают контур `{components.stage-rail.track-border}`, поэтому видны без анимации и в `forced-colors`.

### Progress bar

**Анатомия.** Дорожка `{components.progress-bar.height}` `{components.progress-bar.track}` + контур `{components.progress-bar.track-border}`, заливка `{components.progress-bar.fill-from}` (на `surface-muted` — только `accent-strong`, конец заливки `{components.progress-bar.fill-to}`), голова `{components.progress-bar.head}` `{components.progress-bar.head-color}` с `glow-live`, радиус `{components.progress-bar.radius}`. **Размеры.** Высота `{components.progress-bar.height}`, голова `{components.progress-bar.head}`, ширина по контейнеру. **Состояния.** determinate (`aria-valuenow`), indeterminate — шиммер `{components.motion.duration-shimmer}`, `aria-valuetext="Прогресс неизвестен"`; paused — без анимации; error — заливка `{colors.danger}` + текст причины; hover/active/focus/disabled не применяются, loading — это indeterminate. **Движение.** `{components.progress-bar.motion}`; indeterminate `{components.motion.duration-shimmer}` linear; reduced motion — статичная полоса + текст. **Доступность.** `role="progressbar"`, значения и подпись; не полагаться на анимацию; контур `{components.progress-bar.track-border}` сохраняет видимую дорожку в reduced motion и `forced-colors` (fallback `1px solid CanvasText`).

### Week pulse

**Анатомия.** Семь столбиков по дням: `{components.week-pulse.bar-width}` × `{components.week-pulse.height}`, gap `{components.week-pulse.gap}`, `{components.week-pulse.bar-radius}`; нейтральный — `{components.week-pulse.bar}` + `{components.week-pulse.bar-border}`, live-день — `{components.week-pulse.bar-live}`. `role="img"` + `aria-label` с суммой за неделю; рядом кнопка «Показать таблицей» `{spacing.touch-target}`, раскрывающая таблицу «день → значение» (видимую или sr-only). **Размеры.** height `{components.week-pulse.height}`, bar `{components.week-pulse.bar-width}`, gap `{components.week-pulse.gap}`; подпись `{components.week-pulse.label}`. **Состояния.** loading — скелетон; empty — «Нет данных за неделю»; error — текст; hover — подсказка значения; reduced motion — без анимации. **Движение.** Нет. **Доступность.** `role="img"` + `aria-label`; sr-only таблица с `<caption>`; значения не только высотой столбика (текст/таблица); кнопка «Показать таблицей» доступна с клавиатуры и не является единственным способом прочитать данные; в `forced-colors` столбики сохраняют контур.

### Input, textarea, select

**Анатомия.** Поле `{components.input.height}` (`{components.input.height-mobile}` на телефоне), padding-x `{components.input.padding-x}`, фон `{components.input.background}`, граница `{components.input.border}` (3.61:1), радиус `{components.input.radius}`, текст `{components.input.text}`, placeholder `{components.input.placeholder}` (4.78:1 — проходит). Над полем — `label` 11/600 UPPERCASE с отступом 6; под полем — helper `body-sm` `text-muted`; ошибка — `danger` + иконка + текст, `aria-invalid` и `aria-describedby`. Селект — нативный, шеврон 12, та же геометрия. Textarea — min-height `{components.textarea.min-height}` (`{components.textarea.height-mobile}` на телефоне), padding `{components.textarea.padding}`, resize vertical. **Размеры.** `{components.input.height}` / `{components.input.height-mobile}`; select `{components.select.height}` / `{components.select.height-mobile}`; textarea `{components.textarea.min-height}` / `{components.textarea.height-mobile}`. **Состояния.** default; hover — фон `color-mix(text 4%, bg-elevated)` при границе `border-strong`; focus — граница `focus` + кольцо 2 px offset 2; filled — без изменений; error — граница `danger` + helper; disabled — opacity .45, фон `surface-muted`, `cursor:not-allowed`; loading (асинхронная проверка) — 14 px дуга справа, `aria-busy`, поле остаётся редактируемым или блокируется по смыслу. **Движение.** 120 ms граница/кольцо; reduced motion — мгновенно. **Доступность.** Видимый `<label>` (не placeholder); ошибка связана и озвучена; обязательность — словом «обязательно», не звёздочкой без легенды; селект открывается с клавиатуры; тач-цель ≥44.

### Switch

**Анатомия.** Дорожка `{components.switch.width}` × `{components.switch.height}` (`{rounded.full}`), кнопка `{components.switch.knob}`; off — `{components.switch.track-off}` + `{components.switch.track-off-border}`, on — `{components.switch.track-on}` + `{components.switch.track-on-border}`; кнопка off — `{components.switch.knob-off}`, on — `{components.switch.knob-on}`. Подпись — видимый текст рядом, `role="switch"` + `aria-checked`, `aria-labelledby`; объяснение — `aria-describedby`. **Размеры.** Дорожка `{components.switch.width}` × `{components.switch.height}`, кнопка `{components.switch.knob}`, hit `{components.switch.hit-size}`; на десктопе hit может быть 24 px, на телефоне — 44. **Состояния.** off/on; hover — кнопка смещается без смены цвета; focus-visible — `{components.switch.focus}` + offset `{components.switch.focus-offset}` на дорожке; disabled — opacity `{components.switch.disabled-opacity}` и `cursor:not-allowed`; loading не применяется (при ошибке переключатель откатывается). **Движение.** `{components.switch.motion}`; reduced motion — без сдвига кнопки. **Доступность.** `role="switch"`, имя из видимой подписи; состояние читается словом; off/on не только цветом (положение кнопки); 44 px на телефоне; ошибка откатывается и озвучивается inline.

### Checkbox and radio

**Анатомия.** Чекбокс — квадрат `{components.checkbox.size}` `{components.checkbox.radius}`, фон `{components.checkbox.background}`, граница `{components.checkbox.border}`; checked — `{components.checkbox.checked-background}` с галочкой `{components.checkbox.checked-foreground}`, граница `{components.checkbox.checked-border}`; indeterminate — `{components.checkbox.indeterminate-background}` с горизонтальной чертой. Радио — круг `{components.radio.size}` с границей `{components.radio.border}`; checked — `{components.radio.checked-border}` + точка `{components.radio.checked-dot}`. Оба — нативный `<input>` (визуально скрытый, но фокусируемый) или `role` с `aria-checked`; подпись кликабельна и связана. Группа радио — `<fieldset>/<legend>` или `role="radiogroup"` + `aria-labelledby`; ошибка группы — `aria-describedby`. **Размеры.** `{components.checkbox.size}`; hit `{components.checkbox.hit-size}` на десктопе (24) / `{components.checkbox.hit-size-mobile}` на телефоне (44); gap `{components.checkbox.label-gap}`; группа — `{components.radio.group-gap}`. **Состояния.** unchecked/checked/indeterminate (только чекбокс); hover — граница `{colors.accent-strong}`; focus-visible — `{components.checkbox.focus}` + offset; disabled — opacity; error — граница `{colors.danger}` + сообщение; loading не применяется. **Движение.** `{components.checkbox.motion}`; reduced motion — мгновенно. **Доступность.** `Space` переключает, стрелки двигают радио; группа названа; выбор не только цветом (галочка/точка); 44 px на телефоне; имя и описание связаны.

### Menu

**Анатомия.** Всплывающий список `role="menu"`: `{components.menu.background}`, `{components.menu.border}`, `{components.menu.radius}`, `{components.menu.shadow}`, padding `{components.menu.padding}`; пункт `{components.menu.item-height}` с `role="menuitem"`, hover/подсветка `{components.menu.item-hover}`, опасное действие — `{components.menu.danger-foreground}` + иконка. Триггер — кнопка с `aria-haspopup="menu"` + `aria-expanded` + `aria-controls`, hit `{components.menu.trigger-size}` (44), имя называет объект («Действия с раннером {имя}»). **Размеры.** min/max width `{components.menu.min-width}` / `{components.menu.max-width}`; пункт `{components.menu.item-height}`; padding `{components.menu.padding}`. **Состояния.** closed/open; hover/highlight; disabled пункт — `aria-disabled`, объяснение не скрывается; focus — кольцо на пункте; loading не применяется. **Движение.** `{components.menu.motion}`; reduced motion — без сдвига. **Доступность.** `↑/↓`, Home/End, `Enter`/`Space`, `Esc` закрывает и возвращает фокус триггеру; `aria-expanded` переключается вместе с меню; закрытие всегда возвращает фокус на триггер; пункты не вложены в ссылку строки.

### Tooltip

**Анатомия.** Текстовая подсказка `role="tooltip"`: `{components.tooltip.background}` + `{components.tooltip.foreground}`, `{components.tooltip.radius}`, `{components.tooltip.padding}`, `{components.tooltip.font}`; появляется по hover/focus с задержкой `{components.tooltip.delay-show}`, исчезает через `{components.tooltip.delay-hide}`. **Размеры.** max `{components.tooltip.max-width}`; offset `{components.tooltip.offset}`. **Состояния.** hidden/visible; disabled — показывается на focus; loading не применяется. **Движение.** `{components.tooltip.motion}`; reduced motion — мгновенно. **Доступность.** Не единственный носитель смысла: тот же текст есть в `aria-label`/`aria-describedby`; не перекрывает фокус; закрывается `Esc`; на тач не показывается — дублируется видимым текстом.

### Popover

**Анатомия.** Поповер — `role="dialog"` (если внутри интерактив) или `role="group"`: `{components.popover.background}`, `{components.popover.border}`, `{components.popover.radius}`, `{components.popover.shadow}`, padding `{components.popover.padding}`; триггер с `aria-expanded` + `aria-controls`. **Размеры.** min/max width `{components.popover.min-width}` / `{components.popover.max-width}`; offset `{components.popover.offset}`. **Состояния.** closed/open; loading — скелетон; empty — текст; focus-visible внутри. **Движение.** `{components.popover.motion}`; reduced motion — fade. **Доступность.** Фокус-трап для интерактивного поповера; `Esc` и клик вне закрывают; фокус возвращается триггеру; позиция не перекрывает триггер и не уходит за viewport; на телефоне — лист.

### Avatar

**Анатомия.** Круг `{components.avatar.size}` (`{components.avatar.radius}`) с инициалом `{components.avatar.font}`; фон `{components.avatar.background}`, текст `{components.avatar.foreground}`, граница `{components.avatar.border}`; проект-аватар — квадрат `{components.avatar.project-radius}` (`rounded.sm`) с ключом проекта. Статус присутствия — точка `{components.avatar.status-size}` с обводкой `{components.avatar.status-border}`. **Размеры.** `{components.avatar.size-xs}` / `{components.avatar.size-sm}` / `{components.avatar.size}` / `{components.avatar.size-lg}`; инициал один-два символа; изображение из Pocket ID — `alt` с именем, при отсутствии или запрете CSP — инициал. **Состояния.** default; image/initials; hover — только если ведёт в профиль; focus — кольцо; disabled/loading не применяются; missing image — инициал. **Движение.** Нет. **Доступность.** Декоративный аватар рядом с именем — `aria-hidden`; кликабельный — `aria-label` с именем; цвет инициала не единственный носитель; статус — точкой + текстом.

### Banner and alert

**Анатомия.** Полоса на всю ширину контента: иконка `{components.banner.icon}`, текст `{components.banner.font}`, действие-ссылка/кнопка, закрытие `{components.banner.dismiss-size}`. Смысл: info (`{components.banner.info-border}` / `{components.banner.info-background}`), warning, danger, success; фон — 8% смыслового цвета поверх `{colors.surface}`, текст `{components.banner.foreground}` (16.05–16.67:1 на 8% тинте). `role="status"` для info/warning/success; `role="alert"` только для ошибки действия в контексте. **Размеры.** padding `{components.banner.padding}`, radius `{components.banner.radius}`, action-height `{components.banner.action-height}`. **Состояния.** visible; dismissible; persistent (offline/degraded); action; loading не применяется. **Движение.** `{components.banner.motion}`; reduced motion — без сдвига. **Доступность.** Текст называет состояние словами; закрытие с `aria-label`; не перекрывает фокус; `role="status"` не дублирует тост; цвет — не единственный носитель.

### Tabs

**Анатомия.** Строка вкладок: `role="tablist"`, таб — высота `{components.tab.height}` (`{components.tab.height-mobile}` мобайл), padding-x `{components.tab.padding-x}`, `{components.tab.font}`/500, неактивный `{components.tab.inactive-color}`, активный `{components.tab.active-color}` 600 с индикатором `{components.tab.indicator}` по нижней границе; hover — `{components.tab.hover-background}`, радиус `{components.tab.radius}`; бейдж-счётчик `{typography.mono-sm.fontSize}`. Индикатор — `accent-strong`, потому что он лежит на `surface-muted` (accent там 2.97:1 в светлой). **Размеры.** `{components.tab.height}` / `{components.tab.height-mobile}`; индикатор 2; gap `{components.tab.gap}`. **Состояния.** default; hover; active (selected); focus-visible (кольцо); disabled — `text-faint`, opacity .6; loading — таб не показывает собственный лоадер, скелетон живёт в панели. На телефоне вкладки скроллятся горизонтально с `scroll-snap` и маской края, без переноса. **Движение.** 200 ms индикатор/фон; reduced motion — мгновенно. **Доступность.** Ровинг-таб-индекс, стрелки ←/→, Home/End; `aria-selected`, `aria-controls`, панель `role="tabpanel"` + `aria-labelledby`; горизонтальный скролл доступен с клавиатуры; фокус не теряется.

### List row

**Анатомия.** Строка списка: заголовок — ссылка `{components.list-row.title}`, метаданные `{components.list-row.meta}` `{components.list-row.meta-color}`, опциональный бейдж/статус, шеврон `{components.list-row.chevron}`; на десктопе — divider `{components.list-row.divider}` сверху, без фона; на телефоне — карточка padding `{spacing.4}`, радиус `{components.list-row.radius}`, gap `{spacing.2}`. **Паттерн строки — один:** заголовок — единственная ссылка, растянутая на всю строку (`stretched link`); меню действий — **сиблинг** вне `<a>`, `{components.list-row.action-size}` × `{components.list-row.action-size}`, с `aria-haspopup="menu"` + `aria-expanded` + `aria-controls`. Кнопка меню не вложена в ссылку: слой меню получает `pointer-events: auto` поверх `::after` ссылки — документированное исключение из «одна ссылка на строку», иначе клик по меню съедался бы растянутой ссылкой. Вложенных ссылок нет. **Размеры.** min-height `{components.list-row.min-height}`; padding `{components.list-row.padding}`; шеврон `{components.list-row.chevron}`; тач-цель — вся строка; кнопка меню `{components.list-row.action-size}`. **Состояния.** default; hover — `{components.list-row.hover}` (`{components.list-row.motion}`); active — `brightness(.99)`; focus-visible — кольцо на строке/кнопке; disabled — не применяется; loading — 3 скелетон-строки. **Движение.** `{components.list-row.motion}`; reduced motion — без перехода. **Доступность.** Заголовок — имя ссылки; шеврон `aria-hidden`; меню доступно с клавиатуры и имеет 44 px цель; длинный заголовок — одна строка с `title`/`aria-label` и полным текстом; открытие меню возвращает фокус на кнопку.

### Data table and card adaptation

**Анатомия (≥768).** Семантическая `table`: заголовок `{components.data-table.header-font}` `{components.data-table.header-color}` UPPERCASE, высота `{components.data-table.header-height}`; строка `{components.data-table.row-height}`; padding `{components.data-table.cell-padding}`; разделители `{components.data-table.border}`; hover `{components.data-table.hover}`; числовые колонки — `{components.data-table.numeric-font}` tabular, выравнивание вправо; сортировка — кнопка в `th` с `aria-sort`; действия — иконка/кнопка `{components.data-table.action-size}`. Без зебры и без «списка ради списка». **Клик по строке отсутствует:** строка не является ссылкой и не открывается по `Enter`; действия — только явные кнопки/меню. **Адаптация (<768).** `[ASSUMPTION]` Та же DOM-таблица: `thead` скрывается визуально (но не из дерева доступности), каждая строка становится карточкой `{components.list-row.radius}` с padding `{spacing.4}` и gap `{spacing.2}`; каждая ячейка получает подпись из `data-label` (`{typography.label.fontSize}` `{colors.text-faint}`); заголовок строки — `{typography.body.fontSize}`/600; действия — `{components.data-table.action-size}`, не вложены в ссылку строки; карточки разделяются 8 px. Горизонтального скролла нет; проверка на 390 px. **Размеры.** Строка `{components.data-table.row-height}`, заголовок `{components.data-table.header-height}`, карточка padding `{spacing.4}`. **Состояния.** default; hover строки (только подсветка, не навигация); focus сортировки; loading — 5 скелетон-строк; empty — empty-state внутри таблицы; error — инлайн-строка с retry; disabled — строки не бывает, бывают недоступные действия. **Движение.** `{components.list-row.motion}` hover; reduced motion — без перехода. **Доступность.** `caption` (может быть sr-only), `scope="col"`, `aria-sort`, карточный режим сохраняет подписи; **клик по всей строке отсутствует — действия отдельными кнопками**; числовые значения не теряют подпись.

### Sheet

**Анатомия.** Мобильный нижний лист: `role="dialog"`, `aria-modal="true"`, ручка 36×4 (`full`), **кнопка «Закрыть» `{components.sheet.close-size}`×`{components.sheet.close-size}` в шапке** (иконка ×, `aria-label="Закрыть"`, hit 44×44), заголовок `h2`, контекст `body-sm`, опции, комментарий, primary `{components.button-primary.height-lg-mobile}`, «Позже», сноска о последствии. Фон `{components.sheet.background}`, верхний радиус `{components.sheet.radius-top}`, граница `{components.sheet.border}`, `{components.sheet.shadow}`, scrim `{components.sheet.scrim}` с blur `{components.sheet.scrim-blur}`. Sheet — только <768; на ≥768 то же решение открывается Dialog (`{spacing.dialog-md}`). **Размеры.** max `{components.sheet.max-width}`; padding `{components.sheet.padding}`; опция min-height 56; primary `{components.button-primary.height-lg-mobile}`; safe-area bottom. Мобильный прототип — [pulse-mobile-escalation.png](mockups/pulse-mobile-escalation.png). Закрытие: **кнопка «Закрыть» обязательна в каждом листе** (включая «Ещё» и лист ответа) + `Esc` + свайп/тап по scrim; жест — дополнение, никогда не единственный способ (2.5.7). **Состояния.** closed/open; hover опции — `surface-muted`; dragging (ручка); disabled-опция; submit loading (кнопка с дугой, лист не закрывается); ошибка — инлайн над кнопкой; фокус-трап. **Движение.** Вход `{components.sheet.enter}` (translateY 100% → 0), выход `{components.sheet.exit}`; scrim `{components.motion.duration-base}`; при reduced motion — мгновенно, без сдвига. **Доступность.** Фокус-трап, начальный фокус на заголовке/первой опции, `Esc` и кнопка «Закрыть» закрывают, фокус возвращается на триггер; drag имеет кнопочную альтернативу; скринридер читает вопрос и последствия; `aria-labelledby`/`aria-describedby`.

### Dialog

**Анатомия.** Модальное окно: заголовок `h2`/`h3`, тело `body`, действия справа (на телефоне — стек, primary сверху или снизу по смыслу), закрытие ×. Фон `surface`, радиус `lg`, padding 24, `shadow-2`, scrim `overlay`. **Размеры.** max `{components.dialog.max-width}` (`{components.dialog.max-width-sm}` sm); padding `{components.dialog.padding}`; кнопки `{components.button-primary.height}` / `{components.button-primary.height-mobile}`; кнопка «Закрыть» `{components.dialog.close-size}`×`{components.dialog.close-size}`. **Состояния.** open; loading подтверждения (кнопка с дугой, `aria-busy`); error (инлайн, фокус на ошибке); disabled действия; закрыт; hover/active — у кнопок, сам диалог hover не имеет. **Движение.** Вход `{components.dialog.enter}` scale .98→1 + fade, выход `{components.dialog.exit}`; reduced motion — без scale/fade. **Доступность.** `role="dialog"`, `aria-modal`, заголовок связан; кнопка закрытия — 44×44, `aria-label="Закрыть"`; фокус-трап и возврат; Esc; деструктивное подтверждение называет объект и последствие («Удалить интент? Файлы останутся на машине»); primary не активируется по Enter случайно — фокус по умолчанию на безопасном действии.

### Toast

**Анатомия.** Плашка: статус-точка/иконка, заголовок `body-sm` 600, описание `body-sm` `text-muted`, действие-ссылка, закрытие 44 hit. Фон `surface`, граница `border`, радиус `md`, padding 12/14, `shadow-2`. Позиция: десктоп — правый низ, 24 px; телефон — над нижним баром, 16 px + safe-area. **Размеры.** max `{components.toast.max-width}`; закрытие `{components.toast.close-size}`; стек до `{components.toast.max-stack}`, gap `{spacing.2}`; текст `{typography.body-sm.fontSize}`. **Состояния.** entering; visible; paused (hover/focus); dismissed; action (не auto-dismiss); error (`role="alert"`, не закрывается сам); success/info (`role="status"`); focus — на действие/закрытие; disabled/loading не применяются. **Движение.** Вход `{components.toast.enter}` (translateY 8 px + fade), выход `{components.toast.exit}`; авто-скрытие `{components.toast.duration}` только для success/info **без действия**; тост с действием (`{components.toast.action-duration}`) и ошибка (`{components.toast.error-duration}`) не закрываются сами; пауза на hover/focus (`[ASSUMPTION]`: тайминги не заданы контрактом); reduced motion — без сдвига. **Доступность.** success/info — `role="status"` (`aria-live="polite"`), ошибка — `role="alert"` (`assertive`); закрытие с `aria-label`, таймер приостанавливается, фокус не перехватывается; действие доступно с клавиатуры; PWA-тост «Доступна новая версия» с «Обновить» не исчезает сам.

### Skeleton

**Анатомия.** Блоки `{components.skeleton.background}` + контур `{components.skeleton.border}` с радиусом `{components.skeleton.radius}` и шиммером `{components.skeleton.shimmer}`; повторяют геометрию цели: строки `{components.skeleton.row-height}`, текстовые полосы `{components.skeleton.text-height}`, карточки 120, рельс — 7 узлов, таблица — 5 строк. Заливка `surface-muted` сама по себе даёт 1.13:1 к `surface` и невидима — видимость обеспечивает контур `border-strong` (3.61:1 / 3.33:1; на `surface-muted` — 3.20:1 / 3.09:1). **Размеры.** `{components.skeleton.text-height}` / 16 / `{components.skeleton.row-height}` / 120 по контексту. **Состояния.** loading (единственное); hover/active/focus/disabled не применяются. **Движение.** Шиммер `{components.skeleton.shimmer}`; при reduced motion — статичная заливка **с контуром**, состояние остаётся видимым и ≥3:1; без анимации форма не исчезает. **Доступность.** Контейнер `aria-busy="true"`, фигуры `aria-hidden`, скрытый текст «Загрузка»; скелетон не заменяет спиннер на auth (там спиннер разрешён); после загрузки — `aria-busy="false"` и фокус не теряется. В `forced-colors` контур — `{components.skeleton.forced-colors}`.

### Empty state

**Анатомия.** Центрированный блок: орб 40 px (или иконка 24 `text-faint`), заголовок `h3`, одно человеческое объяснение `body` `text-muted`, primary-кнопка (или secondary, если нет прав), вторичная ссылка. Без иллюстраций-растров `[ASSUMPTION]`. **Размеры.** max `{components.empty-state.max-width}`; gap `{components.empty-state.gap}`; кнопка `{components.button-primary.height}` / `{components.button-primary.height-mobile}`. **Состояния.** empty; no-results (другая формулировка + очистка фильтра); error (иконка `danger` + retry); no-permission (объяснение роли, без CTA); hover/active/focus/disabled/loading — не применяются к блоку, их несёт CTA-кнопка. **Движение.** Нет; reduced motion не влияет. **Доступность.** Заголовок и описание читаются как группа; CTA имеет имя; пустое состояние не тупик — всегда есть следующий шаг; статус «пусто» не передаётся только картинкой.

### Command palette

**Анатомия.** Оверлей `role="dialog"`, внутри — `combobox`: строка поиска `{components.command-palette.input-height}` с иконкой, группы результатов, строки `{components.command-palette.row-height}` (иконка 16, заголовок 15, метаданные `mono-sm` справа, kbd-подсказки), активная строка — 8% `accent` + левая полоса `{components.command-palette.active-bar}` (`accent-strong`, потому что полоса лежит на тинте); футер с подсказками клавиш. Фон `surface`, радиус `lg`, `shadow-2`, scrim `overlay`; ширина 640, top 15vh, max-height 70vh `[ASSUMPTION]`. На телефоне — полноэкранный поиск (`100dvh`), без ⌘K. **Размеры.** `{components.command-palette.width}` / `{components.command-palette.input-height}` / `{components.command-palette.row-height}`; макс 8 видимых строк + скролл `[ASSUMPTION]`. **Состояния.** closed; open; loading (3 скелетон-строки); empty («Ничего не нашлось. Попробуйте название интента, проекта или действие.» — одна строка, микрокопирайт в EXPERIENCE); error; hover строки — 4% `accent` без полосы; keyboard-active. **Движение.** Вход 200 ms fade + −4 px, выход 120 ms; reduced motion — без движения. **Доступность.** ⌘K / Ctrl+K, Esc, ↑↓, Enter; `Tab` двигается между строкой ввода и футером и **не закрывает** палитру; `Esc` закрывает и возвращает фокус триггеру; `aria-expanded`, `aria-controls`, `aria-activedescendant`; фокус-трап; мобильный вариант доступен кнопкой поиска; счётчик результатов объявляется.

### Notification bell

**Анатомия.** Иконочная кнопка `{components.notification-bell.size}` (`{components.notification-bell.size-mobile}` мобайл), иконка `{components.notification-bell.icon}`/`{components.notification-bell.icon-mobile}`, `{components.notification-bell.foreground}`, радиус `{components.notification-bell.radius}`; бейдж `{components.notification-bell.badge-height}` справа сверху: фон `{components.notification-bell.badge-background}`, текст `{components.notification-bell.badge-foreground}`, `{components.notification-bell.badge-font}`, cap «99+» `[ASSUMPTION]`, ширина по контенту; поповер 360 px, радиус `lg`, `shadow-2`, заголовок «Уведомления», список, «Отметить всё прочитанным». **Размеры.** `{components.notification-bell.size}` / `{components.notification-bell.size-mobile}`; бейдж `{components.notification-bell.badge-height}`; поповер `{components.notification-bell.popover-width}`. **Состояния.** default; hover (`surface-muted`, `text`); active (`brightness(.97)`); open (`surface-muted` + `border-strong`); unread (бейдж с числом); focus; disabled — не применяется; loading — скелетон в поповере. **Движение.** 200 ms фон/граница, поповер fade + 4 px; бейдж не пульсирует; reduced motion — без движения. **Доступность.** `aria-label` включает видимую строку и состояние («Уведомления, 99+ новых»), а не только точное число (2.5.3 Label in Name); `aria-expanded`, `aria-controls`, `aria-haspopup="dialog"`; видимый бейдж не является единственным носителем — подпись в поповере; `Esc` закрывает и возвращает фокус на колокол; новые уведомления объявляются `aria-live`.

### Compositions

Композиция — не новый компонент, а названная сборка базовых. Одна строка анатомии на каждую.

| Композиция | Анатомия | Из чего собрана |
|---|---|---|
| Навигационный каркас | Сайдбар: вордмарк → переключатель проекта → primary «Новый интент» → пункты; рельс: аватар проекта + иконки `{components.nav-item.rail-size}`; низ телефона: 5 слотов не ниже `{components.nav-item.bottom-slot-min}`. Активный пункт — `{components.nav-item.active-background}` + `{components.nav-item.active-foreground}` + иконка `{components.nav-item.active-icon}` + полоса `{components.nav-item.active-bar}`; **никакой полупрозрачной акцентной заливки**. Счётчики — «99+», ширина по контенту, `aria-label` с видимой строкой; обновляются по SSE. | `nav-item`, `logo`, `avatar`, `badge`, `tooltip` (подпись рельса), `breadcrumbs` (только на деталях) |
| Хлебные крошки | Каждый сегмент — ссылка, текущий — `aria-current="page"`; длинный заголовок обрезается с `title` и полным текстом в имени; высота `{components.breadcrumbs.height}`. | `breadcrumbs`, `nav-item` |
| Переключатель проекта | Ширина `{components.project-switcher.width}`; аватар-инициал + имя + «N участников · N раннеров»; поиск при >8 проектах; выбор меняет контекст; `↑/↓`, `Enter`, `Esc` возвращает фокус на триггер. | `project-switcher`, `avatar`, `menu`/`popover`, `input` (поиск) |
| План-доска | Колонки по статусу, карточка build-задачи: id, заголовок, AC-чипы, раннер, статус, зависимость «после #2». **Drag-and-drop запрещён** — статусы двигает система; на телефоне — сгруппированный список без горизонтального скролла. | `plan-board`, `card`, `badge`, `status-dot`, `stage-rail` (компакт) |
| Фронт-офис | Шторка `{components.front-office.width}` (на телефоне — полноэкранный лист); история пузырей; пользователь — сплошной `{components.front-office.bubble-user-background}` + `{components.front-office.bubble-user-foreground}`, ассистент — `{components.front-office.bubble-assistant-background}`; поле ввода с лимитом `{components.front-office.message-max-chars}` символов (20 000, `SubmitMessageInput`) и счётчиком при приближении; статус присутствия текстом + орб-кнопка. | `front-office`, `avatar`, `input`/`textarea`, `banner` (ошибка), `sheet` на телефоне |
| Спека и AC-список | Строка AC: id `{components.spec-ac-list.id-font}`, формулировка `{components.spec-ac-list.statement}`, статус точка + слово; «Детали» раскрывает DoD, sha, id; копирование sha — кнопка с тостом. | `spec-ac-list`, `badge`, `status-dot`, `button` (secondary/ghost), `toast` |
| Память: результат | Попадание: тип, формулировка, дата, источник, бейдж свежести; «Почему так →» — ссылка `{components.memory-result.source-color}`; degraded — `banner`; пустой запрос — последние решения. | `memory-result`, `badge`, `status-dot`, `banner`, `list-row` |
| Строка опции эскалации | `{components.escalation-option.min-height}`; радио слева, вариант + подсказка стоимости/риска, рекомендация — бейдж; выбранная — `{components.escalation-option.selected-border}` + `{components.escalation-option.selected-background}`; вся строка — цель `{components.escalation-option.hit-size}`; выбор меняется до отправки. | `escalation-option`, `radio`, `badge`, `body-sm` |
| PWA-промпт | Карточка `{components.pwa-prompt.max-width}`: «Установить приложение» / «Доступно обновление», одно объяснение, primary + «Позже»; закрытие 44; фокус не перехватывается; при обновлении — defer при любой открытой форме/модале, восстановление фокуса и скролла после reload. | `pwa-prompt`, `banner`, `button`, `dialog`/`toast` |

Правило одно для всех композиций: **счётчик и статус не передаются только цветом**; видимая строка входит в `aria-label`; меню/поповер закрываются с возвратом фокуса на триггер (`aria-expanded` + `aria-controls`).

## Do's and Don'ts

| Do | Don't |
|---|---|
| Мята (`{colors.accent}`) только для живого/текущего/primary: live-точка, текущий узел, primary-кнопка, прогресс | Красить мятой фон страницы, заголовки и статичные иконки навигации «для стиля» |
| Активная навигация — `{colors.surface-muted}` фон + `{colors.text}` + `{colors.accent-strong}` иконка/полоса | Полупрозрачная акцентная заливка навигации с `accent-strong`-подписью |
| Для текста на светлом фоне — `{colors.accent-strong}` (5.30:1), не `{colors.accent}` | Ставить `accent` текстом 13–15 px на белом (3.34:1) |
| Подпись на мятной заливке — `{colors.accent-contrast}` (#04120E); hover/active — `brightness(±6%)` | Белый текст на `{colors.accent}` (3.34:1) или заливка `accent-strong` под тёмной подписью (3.61:1) |
| Границы контролов — `{colors.border-strong}` (3.61/3.33:1); декоративные линии — `{colors.border}` | Обводить поле только `{colors.border}` (1.32/1.26) или убирать границу без фона/тени |
| Статус = точка + текст + `aria`-метка | Передавать статус только цветом |
| Фокус — 2 px `{colors.focus}` + offset 2 px на всех интерактивных элементах | Убирать outline или заменять его сменой цвета без кольца |
| Скелетоны на загрузке поверхностей; спиннер — только auth и внутри кнопки | Крутить спиннер на весь экран или вместо скелетона списка |
| Тач-цели ≥44 px на телефоне; кнопки 44/52 | Иконка 16 px без увеличенной зоны нажатия |
| Одна primary-кнопка на экран/секцию | Две конкурирующие мятные кнопки в одном блоке |
| Микротекст ≥11 px (`label`) и ≥12 px (`mono-sm`) | Текст 8.5–10 px «как в макете» |
| Числа, id, ветки, таймеры — `mono-sm` + tabular-nums | Моноширинный шрифт в прозе и заголовках |
| Радиусы только из шкалы: card 18, panel 14, input/button 10, sheet 24 | Любой радиус вне шкалы `rounded.*` (включая старые моки) |
| Тени — только card/sheet/dialog/toast/palette; glow — только у живого | Неоновая тень у статичных панелей, тень у каждого ряда |
| Стекло (`surface-glass` + blur 14) только над `bg`/градиентом; липкие бары непрозрачны; fallback `surface` | Стекло над `surface`/`surface-muted` или под липкой панелью с текстом |
| Движение по таблице Motion: fast/base/slow, shimmer, пульсы 3.1–4.4 s; при `prefers-reduced-motion` и выключенной «Анимации» — статичные состояния | Анимация дольше 400 ms у смены состояния, параллакс, авто-пульс при reduced motion |
| Скелетон и дорожка рельса: `surface-muted` + контур 1 px `border-strong`; `forced-colors` — `CanvasText` | Скелетон/дорожка без контура, исчезающие в reduced motion или `forced-colors` |
| Счётчики навигации и колокола — «99+», ширина по контенту, `aria-label` с видимой строкой | Разные cap у навигации и колокола или цвет-единственный индикатор на телефоне |
| Бейдж внутри тинта — нейтральный `text-muted` + смысловая точка | Семантический текст бейджа на 8% тинте (4.44:1 в светлой) |
| Empty state: заголовок + человеческое объяснение + CTA | Пустой экран без выхода и без объяснения |
| Таблица → карточки <768 px, без горизонтального скролла | Горизонтальный скролл таблицы на 390 px |
| RU/EN: ширина по контенту, перенос до 2 строк, `min-width` кнопок 88 px | Фиксированная ширина, обрезающий текст в кнопке/табе |
| Контролы — `min-height`; подписи без `overflow: hidden`; 200% и text-spacing не обрезают текст | Жёсткая `height` у кнопки/таба/бейджа, из-за которой подпись клипается |
| Тёмная — дефолт; светлая — равноправная, проверяются обе | Считать светлую «фильтром» и проверять только тёмную |
| Приватность видна в точке сомнения (приёмка, изменённые файлы, раннеры) | Прятать приватность только на лендинге |

## Decisions & open assumptions

Помечены `[ASSUMPTION]` в тексте; это не отдельный канонический раздел, а реестр решений, которые ждут контракта или макета. При появлении источника решение подтверждается или заменяется.

- [ASSUMPTION] Светлая тема: моки утверждены только в тёмной, поэтому светлые поверхности, тинты и тени выведены из таблицы токенов; композиция повторяет тёмную.
- [ASSUMPTION] Брейкпоинты 768/1200 и правая колонка 340 px выбраны из требований «390 px / планшет / десктоп»; моки фиксируют только 1440 и 390.
- [ASSUMPTION] Sheet — только <768; на ≥768 решения и подтверждения открываются Dialog (`{spacing.dialog-md}` = 560, sm `{spacing.dialog-sm}` = 400).
- [ASSUMPTION] Toast: 4000 ms только для success/info **без действия**; тост с действием и ошибка не закрываются сами; ошибка — `role="alert"`, success/info — `role="status"`; пауза на hover/focus.
- [ASSUMPTION] Command palette: 640 px, top 15vh, max 70vh, 8 видимых строк; на телефоне — полноэкранный поиск.
- [ASSUMPTION] Table→card на <768: та же DOM-таблица, заголовки sr-only, подписи через `data-label`; отдельного списка нет.
- [ASSUMPTION] Hover/active заливок — `brightness(±6%)` вместо отдельного hover-токена; минимальный контраст подписи 4.9:1 (primary — 5.08:1).
- [ASSUMPTION] Плотность: строка 48/56, шапка таблицы 40, верхняя панель 56 px — не заданы контрактом, выведены из мока.
- [ASSUMPTION] `color-mix()` доступен в целевых браузерах; fallback — плоская `surface`.
- [ASSUMPTION] Пустые состояния без иллюстраций: орб/иконка, текст, CTA.
- [ASSUMPTION] Бейдж-счётчик ограничен «99+» для навигации и колокола (один cap), поповер 360 px — микровыборы вне контракта.
- [ASSUMPTION] Фокусное кольцо на акцентных тинтах проверено (минимум 3.26:1); при пользовательских темах контраст перепроверяется.
- [ASSUMPTION] Tooltip: задержка показа 300 ms, скрытия 100 ms; Switch 44×24; Checkbox/Radio 20 px с hit 24 (десктоп) / 44 (телефон); Menu item 40 px; Banner tint 8% — микровыборы вне контракта, выведены из моков.
- [ASSUMPTION] Front-office message limit — 20 000 символов, совпадает с `SubmitMessageInput`; другого лимита контракт не знает.
- **Состояния поверхностей.** Полная матрица — в EXPERIENCE (State Patterns): подповерхности проекта 15–17 наследуют строку «Проект», оверлеи 24–27 несут собственные состояния, «Уведомления» получают degraded-ячейку (инбокс из последних событий, честная подпись).
