// Single source of truth for the screen catalog and the automated screen test.
// Every entry is a direct query link into the mock: ?frame=&theme=&params&route=
// The catalog and the test runner both import this file.

export const MOCK = 'ux-overhaul.html';

export const screens = [
  // Работа
  { id: 'work', group: 'Работа', label: 'Работа', route: '/work', expect: { kind: 'work', h1: 'Работа' } },
  { id: 'work-empty', group: 'Работа', label: 'Работа · пусто', route: '/work', params: { scenario: 'empty' }, expect: { kind: 'work', h1: 'Работа' } },
  { id: 'work-error', group: 'Работа', label: 'Работа · ошибка загрузки', route: '/work', params: { scenario: 'error' }, expect: { kind: 'work', h1: 'Работа' } },
  { id: 'work-offline', group: 'Работа', label: 'Работа · офлайн', route: '/work', params: { scenario: 'offline' }, expect: { kind: 'work', h1: 'Работа' } },
  { id: 'work-phone', group: 'Работа', label: 'Работа · телефон', route: '/work', frame: 'phone', expect: { kind: 'work', h1: 'Работа' } },
  { id: 'work-tablet', group: 'Работа', label: 'Работа · планшет', route: '/work', frame: 'tablet', expect: { kind: 'work', h1: 'Работа' } },
  { id: 'work-light', group: 'Работа', label: 'Работа · светлая', route: '/work', theme: 'light', expect: { kind: 'work', h1: 'Работа' } },

  // Интенты
  { id: 'intent-draft', group: 'Интенты', label: 'Черновик · обсуждение', route: '/intents/i-draft', expect: { kind: 'intent', h1: 'Шаблоны интентов для команды' } },
  { id: 'intent-waiting', group: 'Интенты', label: 'Ждёт ответа', route: '/intents/i-markdown', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown' } },
  { id: 'intent-onboarding', group: 'Интенты', label: 'Идёт исполнение', route: '/intents/i-onboarding', expect: { kind: 'intent', h1: 'Онбординг нового участника' } },
  { id: 'intent-queue', group: 'Интенты', label: 'Ждёт свободный слот', route: '/intents/i-queue', expect: { kind: 'intent', h1: 'Сжатие скриншотов при загрузке' } },
  { id: 'intent-failed', group: 'Интенты', label: 'Сбой проверки', route: '/intents/i-failed', expect: { kind: 'intent', h1: 'Ретраи раннера после обрыва' } },
  { id: 'intent-acceptance', group: 'Интенты', label: 'Готова приёмка', route: '/intents/i-mobile', expect: { kind: 'intent', h1: 'Мобильная навигация: рельс и нижний бар' } },
  { id: 'intent-paused', group: 'Интенты', label: 'Пауза', route: '/intents/i-search', expect: { kind: 'intent', h1: 'Поиск по памяти проекта' } },
  { id: 'intent-done', group: 'Интенты', label: 'Принят', route: '/intents/i-done', expect: { kind: 'intent', h1: 'Тёмная тема в PWA' } },
  { id: 'intent-release', group: 'Интенты', label: 'Релиз · несколько проектов', route: '/intents/i-release', expect: { kind: 'intent', h1: 'Релиз 2026.12: выкладка и миграции' } },
  { id: 'intent-viewer', group: 'Интенты', label: 'Наблюдатель', route: '/intents/i-markdown', params: { viewer: '1' }, expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown' } },
  { id: 'intent-phone', group: 'Интенты', label: 'Интент · телефон', route: '/intents/i-markdown', frame: 'phone', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown' } },
  { id: 'intent-light', group: 'Интенты', label: 'Интент · светлая', route: '/intents/i-markdown', theme: 'light', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown' } },

  // Панели
  { id: 'panel-spec', group: 'Панели интента', label: 'Панель спецификации', route: '/intents/i-markdown?panel=spec', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', panel: 'spec' } },
  { id: 'panel-plan', group: 'Панели интента', label: 'Панель плана', route: '/intents/i-markdown?panel=plan', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', panel: 'plan' } },
  { id: 'panel-execution', group: 'Панели интента', label: 'Панель исполнения · задача', route: '/intents/i-markdown?panel=execution&task=t2', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', panel: 'execution' } },
  { id: 'panel-checks', group: 'Панели интента', label: 'Панель проверок', route: '/intents/i-markdown?panel=checks', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', panel: 'checks' } },
  { id: 'panel-acceptance', group: 'Панели интента', label: 'Панель приёмки', route: '/intents/i-release?panel=acceptance', expect: { kind: 'intent', h1: 'Релиз 2026.12: выкладка и миграции', panel: 'acceptance' } },
  { id: 'panel-spec-phone', group: 'Панели интента', label: 'Спецификация · телефон', route: '/intents/i-markdown?panel=spec', frame: 'phone', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', panel: 'spec' } },

  // Проекты
  { id: 'projects', group: 'Проекты', label: 'Список проектов', route: '/projects', expect: { kind: 'projects', h1: 'Проекты' } },
  { id: 'projects-phone', group: 'Проекты', label: 'Проекты · телефон', route: '/projects', frame: 'phone', expect: { kind: 'projects', h1: 'Проекты' } },
  { id: 'projects-light', group: 'Проекты', label: 'Проекты · светлая', route: '/projects', theme: 'light', expect: { kind: 'projects', h1: 'Проекты' } },
  { id: 'project-new', group: 'Проекты', label: 'Новый проект · владелец', route: '/projects/new', expect: { kind: 'project-new', h1: 'Новый проект' } },
  { id: 'project-new-editor', group: 'Проекты', label: 'Новый проект · редактор', route: '/projects/new', params: { role: 'editor' }, expect: { kind: 'project-new', h1: 'Новый проект' } },
  { id: 'project-backend', group: 'Проекты', label: 'Проект backend · обзор', route: '/projects/backend', expect: { kind: 'project', h1: 'backend' } },
  { id: 'project-backend-members', group: 'Проекты', label: 'Проект backend · доступ', route: '/projects/backend/members', expect: { kind: 'project', h1: 'backend' } },
  { id: 'project-backend-settings', group: 'Проекты', label: 'Проект backend · настройки', route: '/projects/backend/settings', expect: { kind: 'project', h1: 'backend' } },
  { id: 'project-backend-runners', group: 'Проекты', label: 'Проект backend · раннеры', route: '/projects/backend/runners', expect: { kind: 'project', h1: 'backend' } },
  { id: 'project-tokens', group: 'Проекты', label: 'Проект tokens · второе пространство', route: '/projects/tokens', expect: { kind: 'project', h1: 'tokens' } },
  { id: 'project-phone', group: 'Проекты', label: 'Проект · телефон', route: '/projects/backend', frame: 'phone', expect: { kind: 'project', h1: 'backend' } },

  // Пространство
  { id: 'workspace', group: 'Пространство', label: 'Пространство «Платформа»', route: '/workspace', expect: { kind: 'workspace', h1: 'Платформа' } },
  { id: 'workspace-design', group: 'Пространство', label: 'Пространство «Дизайн-система»', route: '/workspace', params: { workspace: 'design' }, expect: { kind: 'workspace', h1: 'Дизайн-система' } },
  { id: 'workspace-phone', group: 'Пространство', label: 'Пространство · телефон', route: '/workspace', frame: 'phone', expect: { kind: 'workspace', h1: 'Платформа' } },
  { id: 'workspace-light', group: 'Пространство', label: 'Пространство · светлая', route: '/workspace', theme: 'light', expect: { kind: 'workspace', h1: 'Платформа' } },

  // Раннеры, память, журнал
  { id: 'runners', group: 'Раннеры', label: 'Раннеры', route: '/runners', expect: { kind: 'runners', h1: 'Раннеры' } },
  { id: 'runners-phone', group: 'Раннеры', label: 'Раннеры · телефон', route: '/runners', frame: 'phone', expect: { kind: 'runners', h1: 'Раннеры' } },
  { id: 'runners-target', group: 'Раннеры', label: 'Раннеры · офлайн-раннер (цель уведомления)', route: '/runners?runner=ci-builder', expect: { kind: 'runners', h1: 'Раннеры' } },
  { id: 'memory', group: 'Память', label: 'Память', route: '/memory', expect: { kind: 'memory', h1: 'Память' } },
  { id: 'memory-phone', group: 'Память', label: 'Память · телефон', route: '/memory', frame: 'phone', expect: { kind: 'memory', h1: 'Память' } },
  { id: 'journal', group: 'Журнал', label: 'Журнал', route: '/notifications', expect: { kind: 'notifications', h1: 'Журнал' } },
  { id: 'journal-phone', group: 'Журнал', label: 'Журнал · телефон', route: '/notifications', frame: 'phone', expect: { kind: 'notifications', h1: 'Журнал' } },

  // Настройки, агенты, CLI
  { id: 'settings', group: 'Настройки', label: 'Настройки', route: '/settings', expect: { kind: 'settings', h1: 'Настройки' } },
  { id: 'settings-phone', group: 'Настройки', label: 'Настройки · телефон', route: '/settings', frame: 'phone', expect: { kind: 'settings', h1: 'Настройки' } },
  { id: 'settings-light', group: 'Настройки', label: 'Настройки · светлая', route: '/settings', theme: 'light', expect: { kind: 'settings', h1: 'Настройки' } },
  { id: 'settings-notifications', group: 'Настройки', label: 'Уведомления', route: '/settings/notifications', expect: { kind: 'settings', h1: 'Уведомления' } },
  { id: 'agents-admin', group: 'Настройки', label: 'Агенты · администратор', route: '/agents', params: { role: 'admin' }, expect: { kind: 'agents', h1: 'Агенты' } },
  { id: 'agents-owner', group: 'Настройки', label: 'Агенты · владелец (закрыто)', route: '/agents', expect: { kind: 'agents', h1: 'Агенты' } },
  { id: 'cli', group: 'Настройки', label: 'CLI', route: '/cli', expect: { kind: 'cli', h1: 'CLI' } },

  // Публичные
  { id: 'landing', group: 'Публичные', label: 'Лендинг', route: '/', expect: { kind: 'landing', h1: 'Скажите, что нужно' } },
  { id: 'landing-phone', group: 'Публичные', label: 'Лендинг · телефон', route: '/', frame: 'phone', expect: { kind: 'landing', h1Any: true } },
  { id: 'landing-light', group: 'Публичные', label: 'Лендинг · светлая', route: '/', theme: 'light', expect: { kind: 'landing', h1Any: true } },
  { id: 'login', group: 'Публичные', label: 'Вход', route: '/login', expect: { kind: 'login', h1: 'Вход в Intentra' } },
  { id: 'register', group: 'Публичные', label: 'Регистрация закрыта', route: '/register', expect: { kind: 'register', h1: 'Регистрация закрыта' } },
  { id: 'auth-error', group: 'Публичные', label: 'Ошибка входа', route: '/auth-error', expect: { kind: 'auth-error', h1: 'Pocket ID не подтвердил вход' } },
  { id: 'public-404', group: 'Публичные', label: 'Публичная 404', route: '/missing', expect: { kind: 'public-notfound', h1: 'Страница не найдена' } },
  { id: 'notfound', group: 'Публичные', label: '404 внутри приложения', route: '/nope', expect: { kind: 'notfound' } },

  // Роли
  { id: 'role-nonmember', group: 'Роли', label: 'Не участник', route: '/work', params: { role: 'nonmember' }, expect: { kind: 'work', h1: 'Нет доступа к пространству' } },
  { id: 'role-editor', group: 'Роли', label: 'Редактор', route: '/work', params: { role: 'editor' }, expect: { kind: 'work', h1: 'Работа' } },
  { id: 'role-viewer', group: 'Роли', label: 'Наблюдатель', route: '/work', params: { role: 'viewer' }, expect: { kind: 'work', h1: 'Работа' } },
  { id: 'role-admin', group: 'Роли', label: 'Администратор инстанса', route: '/work', params: { role: 'admin' }, expect: { kind: 'work', h1: 'Работа' } },

  // Оверлеи
  { id: 'overlay-palette', group: 'Оверлеи', label: 'Командная палитра', route: '/work', params: { overlay: 'palette' }, expect: { kind: 'work', h1: 'Работа', overlay: { palette: true } } },
  { id: 'overlay-bell', group: 'Оверлеи', label: 'Колокол', route: '/work', params: { overlay: 'bell' }, expect: { kind: 'work', h1: 'Работа', overlay: { pop: 'bell' } } },
  { id: 'overlay-user', group: 'Оверлеи', label: 'Меню пользователя', route: '/work', params: { overlay: 'user' }, expect: { kind: 'work', h1: 'Работа', overlay: { pop: 'user' } } },
  { id: 'overlay-workspace', group: 'Оверлеи', label: 'Переключатель пространства', route: '/work', params: { overlay: 'workspace' }, expect: { kind: 'work', h1: 'Работа', overlay: { pop: 'workspace' } } },
  { id: 'overlay-scope', group: 'Оверлеи', label: 'Область интента', route: '/work', params: { overlay: 'scope' }, expect: { kind: 'work', h1: 'Работа', overlay: { pop: 'scope' } } },
  { id: 'overlay-project-filter', group: 'Оверлеи', label: 'Фильтр проектов', route: '/work', params: { overlay: 'project-filter' }, expect: { kind: 'work', h1: 'Работа', overlay: { pop: 'project-filter' } } },
  { id: 'overlay-overflow', group: 'Оверлеи', label: 'Переполнение', route: '/intents/i-markdown', params: { overlay: 'overflow' }, expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', overlay: { pop: 'overflow' } } },
  { id: 'overlay-tz', group: 'Оверлеи', label: 'Часовой пояс', route: '/settings', params: { overlay: 'tz' }, expect: { kind: 'settings', h1: 'Настройки', overlay: { pop: 'tz' } } },
  { id: 'overlay-more', group: 'Оверлеи', label: 'Ещё · телефон', route: '/work', frame: 'phone', params: { overlay: 'more' }, expect: { kind: 'work', h1: 'Работа', overlay: { sheet: 'more' } } },
  { id: 'overlay-runner', group: 'Оверлеи', label: 'Подключить раннер', route: '/runners', params: { overlay: 'runner' }, expect: { kind: 'runners', h1: 'Раннеры', overlay: { sheet: 'runner' } } },
  { id: 'overlay-invite', group: 'Оверлеи', label: 'Пригласить участника', route: '/workspace', params: { overlay: 'invite' }, expect: { kind: 'workspace', h1: 'Платформа', overlay: { sheet: 'invite' } } },
  { id: 'overlay-member', group: 'Оверлеи', label: 'Роль участника', route: '/workspace', params: { overlay: 'member' }, expect: { kind: 'workspace', h1: 'Платформа', overlay: { sheet: 'member' } } },
  { id: 'overlay-agent', group: 'Оверлеи', label: 'Редактор агента', route: '/agents', params: { role: 'admin', overlay: 'agent' }, expect: { kind: 'agents', h1: 'Агенты', overlay: { sheet: 'agent' } } },
  { id: 'overlay-details', group: 'Оверлеи', label: 'Детали интента', route: '/intents/i-markdown', params: { overlay: 'details' }, expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', overlay: { sheet: 'details' } } },
  { id: 'overlay-accept', group: 'Оверлеи', label: 'Приёмка', route: '/intents/i-mobile', params: { overlay: 'accept' }, expect: { kind: 'intent', h1: 'Мобильная навигация: рельс и нижний бар', overlay: { dialog: 'accept' } } },
  { id: 'overlay-cancel', group: 'Оверлеи', label: 'Отмена интента', route: '/intents/i-markdown', params: { overlay: 'cancel' }, expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', overlay: { dialog: 'cancel' } } }
];

export const states = ['loading', 'empty', 'error', 'offline', 'stale', 'readonly', 'success'];

export const stateSurfaces = [
  { id: 'projects', label: 'Проекты', route: '/projects', kind: 'projects' },
  { id: 'project', label: 'Проект backend', route: '/projects/backend', kind: 'project' },
  { id: 'project-new', label: 'Новый проект', route: '/projects/new', kind: 'project-new' },
  { id: 'workspace', label: 'Пространство', route: '/workspace', kind: 'workspace' },
  { id: 'runners', label: 'Раннеры', route: '/runners', kind: 'runners' },
  { id: 'memory', label: 'Память', route: '/memory', kind: 'memory' },
  { id: 'journal', label: 'Журнал', route: '/notifications', kind: 'notifications' },
  { id: 'settings', label: 'Настройки', route: '/settings', kind: 'settings' },
  { id: 'settings-notifications', label: 'Уведомления', route: '/settings/notifications', kind: 'settings' },
  { id: 'agents', label: 'Агенты', route: '/agents', kind: 'agents', params: { role: 'admin' } },
  { id: 'cli', label: 'CLI', route: '/cli', kind: 'cli' }
];
