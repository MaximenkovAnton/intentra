# Design directions — shared brief

## Product

Intentra is an intent-driven delivery orchestrator. A person states an intent in plain language.
An AI "front office" clarifies it, writes a spec with acceptance criteria (AC) and a definition
of done, a mechanical critic reviews the spec, a planner produces a plan, and a local runner
executes build/review/verify jobs with coding agents. The human accepts the result at the end.

Privacy is a product pillar: the control plane never receives code, diffs, logs or model keys.
The runner runs on the developer's machine and reports statuses, findings, metadata and a
content-free diff summary (file names + line counts).

Lifecycle stages (`intake → spec → spec_critic → plan → build → review → verify → accept`);
RU labels used in the UI: **Приём, Спека, Критик, План, Исполнение, Проверка, Приёмка**.

Roles: owner, editor, viewer. Auth is OIDC via Pocket ID (no passwords).

## Decisions already made with the human

- Scope: full product UI — new shell, dashboard, landing page, command palette, memory, chat
  history, spec versions.
- **Superseded 2026-11-27:** this brief originally said "desktop web SPA only (no mobile v1)".
  The human decision recorded in `.memlog.md` brings mobile (responsive web + installable PWA,
  full parity) into scope; `EXPERIENCE.md` is authoritative. The desktop-only line is kept for
  history only. RU primary, EN secondary. Light and dark themes.
- **Progressive disclosure**: one interface. Human-first labels and large steps by default;
  engineering depth (diffs, stages, command palette, raw ids) opens on demand.
- Character: **"living system"** — motion, live statuses, the orchestrator as a calm presence.
  Advanced and technological, but not a static admin panel and not a gaming dashboard.
- Entry flow: a public **landing page** first, then sign-in into the authenticated **dashboard
  "Сегодня"**.
- Audience: professional developers **and** people with no programming background. The same
  screens must read clearly to both. Plain Russian in the default surface; jargon only behind
  "Детали" or in the palette.

## Screens to render (all in one HTML file, three labelled browser frames)

Every frame is 1440 px wide inside a minimal browser chrome (traffic-light dots + address bar).
Give each frame a small label above it: «Лендинг», «Дашборд», «Интент».

### 1. Landing (public)

- Top nav: brand, Возможности, Как работает, Приватность, «Войти».
- Hero: a direction-specific headline, one plain-language sentence explaining the product, a
  primary CTA «Войти через Pocket ID», a secondary link «Как это работает».
- A live-product visual: an intent card moving through the stage rail, plus a compact runner
  status card (live pulse, branch, «+12 / −3»).
- A trust strip: «Код, диффы и логи не покидают вашу машину», «Вход без паролей — Pocket ID»,
  «RU / EN».
- One short "how it works" strip (3 steps, plain language).

### 2. Dashboard «Сегодня»

- Left navigation: Сегодня, Интенты, Проекты, Раннеры, Память, Настройки; project context
  «Alpha»; user «Антон».
- Greeting: «Добрый вечер, Антон», subline «2 решения ждут вас · 3 интента в движении».
- «Требует вас»: an escalation card («Куда сохранять экспорт Markdown?» with options
  «В папку проекта» — рекомендация, «В домашнюю папку», «Спрашивать каждый раз») and an
  acceptance card («Память проекта: 3 факта проверены — принять?»).
- «В движении»: 4 intent rows, each with a compact stage rail and the current stage:
  - «Экспорт интентов в Markdown» — Исполнение, раннер macbook-antona;
  - «Связь памяти с кодом» — Критик, 2 находки;
  - «Онбординг нового участника» — План;
  - «Сравнение раннеров» — Приёмка.
- «Раннеры»: macbook-antona (online, build), homelab (idle), last heartbeat.
- «Память»: 2–3 recent decisions, e.g. «Markdown + front-matter — 14.11».
- At least one extra state visible somewhere: an empty state, a "нет раннеров" warning, or a
  loading shimmer.

### 3. Intent workspace

- Breadcrumb «Проекты / Alpha / Экспорт интентов в Markdown»; status «В работе».
- Statement: «Нужно выгрузить все интенты проекта в Markdown-файлы, чтобы их можно было
  читать без Intentra.»
- Stage rail: Приём ✓, Спека ✓, Критик ✓, План ✓, Исполнение ● (сейчас), Проверка, Приёмка.
- «Сейчас»: build job on macbook-antona, 02:14 elapsed, 4 файла, +186 / −24, live indicator.
- Open escalation card: «Куда сохранять файлы?» — options + recommendation + «Ответить».
- Spec summary: AC-1 («Файлы создаются в папке проекта»), AC-2 («Имя файла — slug интента»),
  AC-3 («История статусов сохраняется»), statuses; link «Открыть спеку».
- Front office chat: assistant message «Спеку проверил критик: 2 замечания закрыты.» and user
  «Не забудь про историю статусов.»
- Right rail: «Дальше: Проверка → Приёмка», a «Детали» disclosure, and a memory reference
  «Решение: Markdown + front-matter (из памяти, 14.11)».
- Privacy note: «Центр не видит код; diff summary без содержимого».

## Rules

- One self-contained HTML file per direction: inline `<style>`, **no JS, no network, no external
  fonts or images**. System font stacks only. Inline SVG for the logo/icons is fine.
- CSS variables for tokens; document concrete hex values in `<style>` comments.
- Subtle CSS animation is allowed (pulse, shimmer, flow) and must respect
  `prefers-reduced-motion: reduce`.
- Accessibility: AA contrast, visible focus styles, semantic landmarks, button/link labels.
- Real Russian copy, no lorem ipsum. No emoji as UI icons. Explain in human language; put
  technical depth behind «Детали».
- Chinese boxes are not acceptable: the mock must look like a finished screen, not a wireframe.
- Only touch your own two files in `.working/`.
- Verify the render: from `/root/projects/intentra/apps/web` run
  `pnpm exec playwright screenshot --wait-for-timeout=800 --viewport-size="1440,1000" --full-page "file:///ABS/PATH.html" "ABS/PATH.png"`
  then inspect the PNG with the read_image tool and fix obvious layout breakage (overflow,
  clipped text, broken grid).

## Direction: Pulse — «живая система»

Personality: a calm, alive control room. Near-black cool graphite, electric mint / cyan accent,
soft violet secondary; translucent surfaces, gentle inner glow, a stage rail that feels like
current flowing through the system. Medium density. Type: Inter/system sans for UI, mono for
numbers and ids. Radii 14–18 px. The AI is a quiet presence: a status pill «Фронт-офис на связи»
with a slow pulse, never a chat bubble on every screen.

Landing headline direction: «Скажите, что нужно. Получите проверенный код.»

## Direction: Forge — «инженерная точность»

Personality: a high-end engineering instrument. Warm near-black, amber/orange accent, steel
grey data, 1 px borders, blueprint grid, uppercase mono micro-labels, sharp 6–10 px radii,
dense but rigorously aligned. Feels precise, expensive, confident — "this machine does serious
work". Motion minimal (cursor-like scan, blinking live dot).

Landing headline direction: «Намерение — в проверенный код.»

## Direction: Aurora — «премиальная студия»

Personality: an AI studio, human and premium. Deep ink-blue surfaces with a soft aurora
gradient (violet → teal), generous whitespace, serif display headings against a clean sans
body, 18–24 px radii, editorial rhythm. The intent reads as a case file with a vertical
timeline. Warm, readable, low-jargon; technical depth is quiet. Motion: slow gradient drift.

Landing headline direction: «Из намерения — в код, который можно принять.»
