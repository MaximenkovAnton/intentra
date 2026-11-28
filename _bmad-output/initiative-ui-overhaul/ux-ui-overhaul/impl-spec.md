# Intentra — Pulse UI: полный продуктовый редизайн

Статус: утверждён человеком 2026-11-27. Ветка: `feat/pulse-ui` в worktree от `main`.

## Задача

Сделать web-интерфейс Intentra красивым и полноценным по утверждённому направлению Pulse:
новый дизайн-слой, публичный лендинг, оболочка, Today, глобальные интенты, проекты, раннеры,
рабочее пространство интента, полная память, in-app уведомления, каналы (Web Push/Telegram/
Email), PWA/offline — на реальных read-model API, с обеими темами, RU/EN, мобильным паритетом
и WCAG 2.2 AA (план доказательств, а не заявление).

Источники истины (в этом же change):
- `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/DESIGN.md` (final)
- `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/EXPERIENCE.md` (final)
- `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/mockups/pulse-desktop.html`, `pulse-mobile.html`, `pulse-light.html`
- `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/validation-report.md`
- `apps/web`, `apps/api`, `packages/contracts`, `crates/` — текущий код; `AGENTS.md` — конвенции.

## Решения человека

1. Мобильный веб + PWA — первоклассная поверхность, полный паритет действий; снимает
   ограничение v1 «без мобильного UI». В первом инкременте обновить `AGENTS.md` (строки про
   «no mobile UI») и `docs/development/web-ui.md`; продуктовая спека v1 считается историей.
2. Тёмная тема — дефолт; светлая — равноправный режим; обе проходят AA.
3. Прогрессивное раскрытие: человеческий язык по умолчанию, инженерная глубина — «Детали»,
   палитра, вторичные вкладки.
4. Уведомления: Web Push, Telegram, Email, in-app — полный набор; в первом релизе колокол и
   inbox появляются вместе с read model, не раньше.
5. Всё одной задачей; board-задачи идут по зависимостям, PWA/каналы — после базовых экранов.

## Scope (инкременты 0–8)

- 0: дизайн-система (токены light/dark, типографика, шрифты, логотип/орб, иконки), примитивы
  и состояния, каркас оболочки, галерея, правка AGENTS/docs.
- 1: read-model API и контракты (`/me/context`, `/today`, `/intents`, overview, runner detail,
  профиль/настройки, версии спеки, история чата, AC/DoD status, поиск для палитры, user SSE).
- 2: публичный лендинг + login + оболочка/маршруты; Today; глобальные интенты; проекты;
  раннеры; базовая память; палитра — базовые переходы и действия.
- 3: рабочее пространство интента (обзор + 6 вкладок, эскалации, приёмка, diff summary,
  фронт-офис).
- 4: полная память — граф, claims, свежесть, degraded, память интента.
- 5: in-app уведомления — таблицы, read model, inbox, колокол, unread, user SSE, тосты.
- 6: каналы — Web Push (VAPID, subscriptions, SW push), Telegram link/bot, Email SMTP,
  матрица предпочтений, тихие часы, безопасность.
- 7: PWA/offline — manifest, SW, install/update, offline shell, кэш данных, nginx/CSP.
- 8: e2e и hardening — три сценария, a11y-матрица, контраст, 390/320/200%, reduced motion,
  bundle, документация, карта возможностей.

## Board-задачи

| id | board | dependsOn | суть |
|---|---|---|---|
| pulse-foundation | spec-driven-delivery | — | Токены, шрифты, логотип, примитивы, оболочка-скелет, галерея, AGENTS/docs, контрастный тест |
| pulse-entry-shell | feature-delivery | pulse-foundation | Публичный/закрытый layout, landing, login+returnTo, маршруты и редиректы, сайдбар/рейл/нижний бар, палитра-база |
| pulse-read-models | spec-driven-delivery | pulse-foundation | Контракты + API + миграции: me/context, today, intents, overview, runner detail, настройки, spec versions, messages, AC/DoD status, search, user SSE |
| pulse-today-intents | feature-delivery | pulse-entry-shell, pulse-read-models | Today, /intents, проекты, раннеры, базовая память; SSE; состояния |
| pulse-intent-workspace | feature-delivery | pulse-entry-shell, pulse-read-models, pulse-today-intents | Обзор-дело, 6 вкладок, эскалации, приёмка, diff, фронт-офис |
| pulse-memory | feature-delivery | pulse-entry-shell, pulse-read-models | Полная память: поиск, граф, claims, свежесть, degraded, память интента |
| pulse-notifications-inapp | spec-driven-delivery | pulse-entry-shell, pulse-read-models, pulse-today-intents | Таблицы/read model, inbox, колокол, unread, user SSE, тосты |
| pulse-channels | spec-driven-delivery | pulse-notifications-inapp | Web Push/VAPID, Telegram link/bot, Email SMTP, предпочтения, тихие часы, безопасность |
| pulse-pwa | spec-driven-delivery | pulse-entry-shell, pulse-notifications-inapp, pulse-channels | Manifest, install/update, offline shell, кэш, расширение `sw.js` (push-handler уже создан в `pulse-channels`), nginx/CSP |
| pulse-e2e-hardening | test-authoring | pulse-intent-workspace, pulse-memory, pulse-channels, pulse-pwa | Три сценария, a11y/контраст/390/320/200%/reduced motion, редиректы, доки, bundle |

## DoD

- Все 10 board-задач done и reviewed; контракт `DESIGN.md`/`EXPERIENCE.md` реализован;
  расхождения — только осознанные решения, зафиксированные в PR.
- Обе темы, 390/768/1200, 320 reflow, 200% текста, reduced motion, forced colors; 14 пунктов
  AA evidence из EXPERIENCE проходят.
- Мобильный паритет: навигация, эскалации, приёмка, настройки, раннеры; 44 px, safe-area,
  bottom sheets, sticky actions.
- Read-model API: OpenAPI, сгенерированный web-клиент, RBAC, миграции, тесты; никаких N+1
  на Today/Intents; AC/DoD статусы обновляются в verify/rework, приёмка правдива.
- Уведомления: in-app inbox переживает рестарт; push доставляется на desktop (обработчик SW,
  deep link); Telegram link одноразовый; email opt-out; тихие часы по таймзоне; payload без
  кода/диффов.
- PWA: установка, offline shell, update-тост, push на установленной PWA, кэш чистится при logout,
  nginx-заголовки и CSP проверены в собранном образе, не только в dev.
- i18n RU/EN без захардкоженных строк; `lang`, плюрализация, aria-ключи.
- Никаких raw hex/px для цветов/шрифтов вне токенов; `prefers-reduced-motion`.
- `pnpm -w typecheck`, `lint`, `test`, `build`; `cargo fmt --check`, `cargo clippy -D warnings`,
  `cargo test`; `pnpm -w e2e` зелёные; e2e в CI или отдельном job.
- Обновлены `AGENTS.md`, `docs/development/web-ui.md`, карта возможностей, скриншоты до/после;
  старые маршруты редиректят, старые ссылки живы.

## Критерии приёмки

AC-1 Лендинг без сессии; `/` для вошедшего → `/today`; login сохраняет `returnTo`; 401 без цикла.
AC-2 Оболочка 390/768/1200: сайдбар/рейл/нижний бар, проект, палитра, тема, язык, профиль;
skip-link и фокус.
AC-3 Today: «Требует вас», «В движении», раннеры, память, неделя; один read-model; SSE.
AC-4 `/intents` фильтрует по проекту/статусу/стадии, таблица→карточки, создание интента.
AC-5 Интент: обзор + вкладки, deep links, эскалация с телефона и десктопа, приёмка правдива,
diff summary без содержимого, история чата.
AC-6 Раннеры: глобальный и проектный список, heartbeat, pairing, действия по ролям.
AC-7 Память: поиск, граф, claims со свежестью, degraded, память интента.
AC-8 Уведомления: inbox, колокол, unread, user SSE, in-app тосты; read model переживает рестарт.
AC-9 Каналы: push/Telegram/email настраиваются, тихие часы, opt-out, секреты только в env.
AC-10 PWA: installable (CDP `Page.getInstallabilityErrors` на собранном образе + ручной чек-лист
установки Chrome; Lighthouse PWA-аудит больше не существует), offline shell, update-тост,
push handler, кэш чистится при logout.
AC-11 E2E трёх сценариев (Антон/Марина/Виктор) + a11y/контраст/мобильные размеры зелёные;
нет console errors; старые маршруты редиректят.
AC-12 Документы и карта возможностей обновлены; гейты зелёные.

## Риски

- Общий `intentra_test` и TRUNCATE: для параллельных board-задач — отдельная БД
  (`intentra_test_<task>`).
- Playwright на образе требует chromium + deps; e2e сейчас не в CI; PWA-тесты — только на
  production-сборке (`vite build` + preview/nginx), не на dev-сервере.
- Миграции Drizzle: снапшот и journal в том же изменении.
- Notification-подсистема — новая: таблицы, контракты, VAPID/SMTP/Telegram, воркер, threat model;
  не делать «UI-only».
- CSP/nginx: inline positioning, IdP-аватар, worker-src/manifest-src; проверить в контейнере.
- Мобильный scope: сначала поправить AGENTS/docs, потом код мобильного шелла.
