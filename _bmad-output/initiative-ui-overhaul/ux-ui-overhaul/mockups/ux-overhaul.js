/* ============================================================
   Intentra UX overhaul — prototype behaviour
   Hash routes, demo data, frame reflow, overlays, click-through.
   No network, no build step, no external assets.
   ============================================================ */
(() => {
'use strict';

/* ---------- Icons (24px grid, 1.7 stroke, reused from ux-refresh-v2) ---------- */
const ICONS = {
  work: '<path d="M4 5.5h16v13H4z"/><path d="M4 14h4l1.4 2h5.2L16 14h4"/>',
  projects: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/>',
  runners: '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h.01M7 17h.01"/>',
  server: '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h.01M7 17h.01"/>',
  memory: '<path d="m12 3 8.5 4.6L12 12.2 3.5 7.6 12 3Z"/><path d="m3.5 12 8.5 4.6 8.5-4.6"/><path d="m3.5 16.4 8.5 4.6 8.5-4.6"/>',
  layers: '<path d="m12 3 8.5 4.6L12 12.2 3.5 7.6 12 3Z"/><path d="m3.5 12 8.5 4.6 8.5-4.6"/><path d="m3.5 16.4 8.5 4.6 8.5-4.6"/>',
  settings: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  agents: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16 9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  pause: '<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>',
  stop: '<circle cx="12" cy="12" r="9"/><path d="M9 9h6v6H9z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-.6 4"/><path d="M20 5v6h-6"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/>',
  message: '<path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  fileDiff: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M9 13h6M9 17h4"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  terminal: '<path d="m5 7 5 5-5 5"/><path d="M12 17h7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 3l3 3M14 6l3 3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  device: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  rotate: '<path d="M20 11a8 8 0 1 1-2.3-5.7"/><path d="M20 4v7h-7"/>',
  command: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>',
  gitBranch: '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 18.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z"/>',
  external: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
  filter: '<path d="M4 5h16l-6 7.2V19l-4 2v-8.8z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/>',
  arrowUp: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  inbox: '<path d="M4 5h16v14H4z"/><path d="M4 14h4l1.4 2h5.2L16 14h4"/>'
};
const icon = (name, cls = '') =>
  `<svg class="icon${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

const brandLockup = (cls = '') =>
  `<span class="brand__lockup ${cls}" aria-hidden="true"><img class="brand__img brand__img--dark" src="brand/intentra-lockup-dark.png" alt=""><img class="brand__img brand__img--light" src="brand/intentra-lockup-light.png" alt=""></span>`;
const brandMark = (cls = '') =>
  `<span class="brand__mark ${cls}" aria-hidden="true"><img class="brand__img brand__img--dark" src="brand/intentra-mark-dark.png" alt=""><img class="brand__img brand__img--light" src="brand/intentra-mark-light.png" alt=""></span>`;
const logoMark = (cls = 'brand__mark') => brandMark(cls);

/* ---------- Demo data ---------- */
const STAGES = ['Приём', 'Спецификация', 'Критик', 'План', 'Исполнение', 'Проверка', 'Приёмка'];

const WORKSPACES = [
  { key: 'platform', name: 'Платформа', short: 'ПЛ', role: 'Владелец', description: 'Продуктовая платформа: сервисы ядра, API, веб и инфраструктура.', created: 'сентябрь 2025', reserved: 0.2, runnerPolicy: 'auto', projects: ['backend', 'api', 'web', 'infra'] },
  { key: 'design', name: 'Дизайн-система', short: 'ДС', role: 'Владелец', description: 'Токены, компоненты и документация продукта.', created: 'октябрь 2025', reserved: 0.2, runnerPolicy: 'auto', projects: ['tokens', 'components', 'docs'] }
];

const PROJECTS = [
  { key: 'backend', name: 'backend', short: 'BE', workspace: 'platform', role: 'Владелец', description: 'Сервисы ядра: интенты, раннеры, память.', repo: 'intentra/backend', branch: 'main', updated: '5 мин назад', joined: 'сентябрь 2025' },
  { key: 'api', name: 'api', short: 'API', workspace: 'platform', role: 'Владелец', description: 'Публичный API и контракты.', repo: 'intentra/api', branch: 'main', updated: '18 мин назад', joined: 'сентябрь 2025' },
  { key: 'web', name: 'web', short: 'WEB', workspace: 'platform', role: 'Владелец', description: 'React SPA и PWA.', repo: 'intentra/web', branch: 'main', updated: '4 мин назад', joined: 'сентябрь 2025' },
  { key: 'infra', name: 'infra', short: 'INF', workspace: 'platform', role: 'Владелец', description: 'Docker, nginx, выкладка и мониторинг.', repo: 'intentra/infra', branch: 'main', updated: 'вчера', joined: 'октябрь 2025' },
  { key: 'tokens', name: 'tokens', short: 'TOK', workspace: 'design', role: 'Владелец', description: 'Токены продукта: цвет, типографика, движение.', repo: 'intentra/tokens', branch: 'main', updated: '2 ч назад', joined: 'октябрь 2025' },
  { key: 'components', name: 'components', short: 'CMP', workspace: 'design', role: 'Владелец', description: 'Компоненты и контракты интерфейса.', repo: 'intentra/components', branch: 'main', updated: '18 мин назад', joined: 'октябрь 2025' },
  { key: 'docs', name: 'docs', short: 'DOC', workspace: 'design', role: 'Владелец', description: 'Документация дизайн-системы.', repo: 'intentra/docs', branch: 'main', updated: 'вчера', joined: 'ноябрь 2025' }
];

const MEMBERS = {
  platform: [
    { name: 'Антон Соколов', login: '@anton', role: 'Владелец', active: 'сейчас', joined: 'сентябрь 2025' },
    { name: 'Марина Ким', login: '@marina', role: 'Редактор', active: '4 мин назад', joined: 'сентябрь 2025' },
    { name: 'Илья Ветров', login: '@ilya', role: 'Редактор', active: '18 мин назад', joined: 'октябрь 2025' },
    { name: 'Виктор Лаптев', login: '@viktor', role: 'Редактор', active: 'вчера', joined: 'октябрь 2025' },
    { name: 'Аня Орлова', login: '@anya', role: 'Наблюдатель', active: '2 дня назад', joined: 'ноябрь 2025' }
  ],
  design: [
    { name: 'Антон Соколов', login: '@anton', role: 'Владелец', active: 'сейчас', joined: 'октябрь 2025' },
    { name: 'Лена Ким', login: '@lena', role: 'Редактор', active: '3 ч назад', joined: 'октябрь 2025' },
    { name: 'Оля Смирнова', login: '@olya', role: 'Наблюдатель', active: 'вчера', joined: 'ноябрь 2025' }
  ]
};

const RUNNERS = [
  { id: 'macbook-antona', name: 'macbook-antona', owner: 'Антон Соколов', workspace: 'platform', project: 'backend', os: 'macOS 15.2 · arm64', status: 'building', slots: 2, reserved: 1, busy: 1, paused: false, heartbeat: '3 с назад', job: 'INT-142 · парсер Markdown', branch: 'intentra/markdown-export', uptime: '4 ч 12 мин' },
  { id: 'ci-builder', name: 'ci-builder', owner: 'Виктор Лаптев', workspace: 'platform', project: 'api', os: 'Ubuntu 24.04 · x86_64', status: 'offline', slots: 2, reserved: 1, busy: 0, paused: false, heartbeat: '42 мин назад', job: null, branch: null, uptime: '—' },
  { id: 'studio-mac', name: 'studio-mac', owner: 'Марина Ким', workspace: 'platform', project: 'infra', os: 'macOS 14.6 · arm64', status: 'idle', slots: 4, reserved: 1, busy: 0, paused: false, heartbeat: '8 с назад', job: null, branch: null, uptime: '1 ч 06 мин' },
  { id: 'design-studio', name: 'design-studio', owner: 'Антон Соколов', workspace: 'design', project: 'tokens', os: 'macOS 15.2 · arm64', status: 'idle', slots: 2, reserved: 1, busy: 0, paused: false, heartbeat: '6 с назад', job: null, branch: null, uptime: '2 ч 18 мин' },
  { id: 'components-mac', name: 'components-mac', owner: 'Лена Ким', workspace: 'design', project: 'components', os: 'macOS 14.6 · arm64', status: 'idle', slots: 2, reserved: 1, busy: 0, paused: false, heartbeat: '9 с назад', job: null, branch: null, uptime: '1 ч 40 мин' },
  { id: 'docs-mac', name: 'docs-mac', owner: 'Марина Ким', workspace: 'design', project: 'docs', os: 'Ubuntu 24.04 · x86_64', status: 'idle', slots: 2, reserved: 1, busy: 0, paused: false, heartbeat: '12 с назад', job: null, branch: null, uptime: '52 мин' }
];

const QUEUE = [
  { pos: 1, intent: 'i-search', workspace: 'platform', project: 'backend', lane: 'batch', wait: '≈ 3–6 мин', reason: 'Освободится слот сборки' },
  { pos: 2, intent: 'i-queue', workspace: 'platform', project: 'web', lane: 'batch', wait: '≈ 8–15 мин', reason: 'Нет раннера проекта web' }
];

const INITIAL_INTENTS = [
  {
    id: 'i-markdown', code: 'INT-142', title: 'Выгрузка интентов в Markdown',
    statement: 'Хочу выгружать интенты в Markdown одним файлом: название, намерение, статус и историю. Файлы должны лежать в репозитории проекта.',
    project: 'platform', author: 'Марина Ким', created: 'сегодня, 12:40', priority: 'high',
    stageIndex: 3, status: 'waiting', statusAge: '4 мин', updated: '4 мин назад',
    runner: null, branch: null, progress: 0, activeTask: 0,
    next: 'Подтвердить состав проектов и распределить задачи.',
    what: 'Состав проектов ещё не подтверждён. Три вопроса открывают план и распределение.',
    job: null,
    plan: [
      { id: '#1', title: 'Схема выгрузки и путь файла', state: 'done', ac: ['AC-1'], runner: 'macbook-antona' },
      { id: '#2', title: 'Парсер Markdown и индекс', state: 'active', ac: ['AC-1', 'AC-2'], runner: 'macbook-antona' },
      { id: '#3', title: 'История статусов в выгрузке', state: 'queued', ac: ['AC-3'], runner: '—' },
      { id: '#4', title: 'Проверки и пример в docs', state: 'queued', ac: ['AC-1', 'AC-3'], runner: '—' }
    ],
    checks: [
      { name: 'lint', tool: 'eslint', status: 'passed', exit: '0', dur: '6 с', attempt: '1' },
      { name: 'typecheck', tool: 'tsc', status: 'passed', exit: '0', dur: '14 с', attempt: '1' },
      { name: 'tests', tool: 'vitest', status: 'running', exit: '—', dur: 'идёт', attempt: '1' },
      { name: 'markdownlint', tool: 'markdownlint', status: 'pending', exit: '—', dur: '—', attempt: '0' }
    ],
    files: [
      { path: 'docs/exports/intents.md', stat: '+84', kind: 'add' },
      { path: 'src/exporter.ts', stat: '+126 −18', kind: 'mod' },
      { path: 'src/exporter.test.ts', stat: '+72', kind: 'add' }
    ],
    acceptance: [
      { id: 'AC-1', text: 'Файл Markdown создаётся в папке проекта', status: 'passed' },
      { id: 'AC-2', text: 'Имя файла — slug интента', status: 'passed' },
      { id: 'AC-3', text: 'История статусов сохраняется', status: 'waiting' }
    ],
    dod: ['Файл проходит markdownlint', 'Ссылки на интенты открываются', 'Пример выгрузки лежит в docs'],
    specVersion: 'v3 · сегодня, 14:05', sha: '4f2a9c1',
    questions: [
      {
        id: 'q1', title: 'Куда сохранять экспорт Markdown?',
        why: 'От пути зависит, попадёт ли файл в историю git и кто его увидит.',
        options: [
          { value: 'project', label: 'В папку проекта', desc: 'docs/exports/ · файл попадёт в историю git.', rec: true },
          { value: 'root', label: 'В корень репозитория', desc: 'Заметнее, но смешивается с исходниками.' },
          { value: 'download', label: 'Скачивать файлом', desc: 'Только у вас; в репозиторий ничего не попадёт.' }
        ]
      },
      {
        id: 'q2', title: 'Нужна ли в выгрузке история статусов?',
        why: 'История увеличит файл примерно вдвое, зато покажет, как интент двигался.',
        options: [
          { value: 'history', label: 'Да, блок в конце', desc: 'Видно каждый этап и дату перехода.', rec: true },
          { value: 'current', label: 'Только текущий статус', desc: 'Короткий файл, без прошлых этапов.' },
          { value: 'done-only', label: 'Только для завершённых', desc: 'История там, где она уже не меняется.' }
        ]
      }
    ],
    messages: [
      { who: 'assistant', role: 'Ассистент', when: '12:41', text: 'Понял. Предлагаю один файл на интент и общий индекс. Уточнил два решения, чтобы не переделывать выгрузку.' },
      { who: 'user', role: 'Марина Ким', when: '12:44', text: 'Да, индекс пригодится. И хочется видеть, как интент двигался.' },
      { who: 'assistant', role: 'Ассистент', when: '12:45', text: 'Тогда сначала соберу экспорт, потом добавлю индекс. Вопросы — в карточке ниже.' }
    ],
    events: [
      { t: '14:22', text: 'Задача #2 · парсер Markdown · запущена' },
      { t: '14:24', text: 'Проверки: lint и typecheck пройдены' },
      { t: '14:26', text: 'Нужен ответ: путь файла и история статусов' }
    ],
    specSummary: 'Один Markdown-файл на интент и общий индекс. Файлы лежат в docs/exports проекта, имя — slug интента.'
  },
  {
    id: 'i-draft', code: 'INT-145', title: 'Шаблоны интентов для команды',
    statement: 'Хочу шаблоны интентов: чтобы типовые задачи начинались с готовой формулировки и критериев. Начать стоит с трёх шаблонов.',
    project: 'design', author: 'Антон Соколов', created: 'сегодня, 13:58', priority: 'low',
    stageIndex: 0, status: 'draft', statusAge: '28 мин', updated: '28 мин назад',
    runner: null, branch: null, progress: 0, activeTask: 0,
    next: 'Обсудить, где хранить шаблоны, и начать работу.',
    what: 'Идёт обсуждение. Ассистент уточняет рамку, работа ещё не начата.',
    job: null, plan: [], checks: [], files: [], acceptance: [], dod: [],
    specSummary: '',
    messages: [
      { who: 'assistant', role: 'Ассистент', when: '13:59', text: 'Можно сделать шаблоны на уровне проекта. Предлагаю начать с трёх: выгрузка, интеграция, дизайн-ревью. Начать работу?' },
      { who: 'user', role: 'Антон Соколов', when: '14:02', text: 'Давай сначала обсудим, где хранить шаблоны и кто сможет их менять.' },
      { who: 'assistant', role: 'Ассистент', when: '14:04', text: 'Хорошо. Шаблоны — часть проекта, доступны всем участникам, менять может владелец и редактор. Когда будете готовы, нажмите «Начать работу».' }
    ],
    events: [{ t: '14:04', text: 'Обсуждение: где хранить шаблоны' }]
  },
  {
    id: 'i-onboarding', code: 'INT-139', title: 'Онбординг нового участника',
    statement: 'Нужен короткий онбординг для нового участника: доступы, локальный раннер, первые три шага по проекту.',
    project: 'platform', author: 'Илья Ветров', created: 'сегодня, 11:20', priority: 'normal',
    stageIndex: 4, status: 'working', statusAge: '18 мин', updated: '2 мин назад',
    runner: 'studio-mac', branch: 'intentra/onboarding', progress: 72, activeTask: 2,
    next: 'Собрать чек-лист доступов и передать на проверку.',
    what: 'Задача 3 из 3 — собирает чек-лист доступов и пишет документ.',
    job: { name: 'сборка онбординга', detail: 'генерирует docs/onboarding.md', elapsed: '6 мин 40 с' },
    plan: [
      { id: '#1', title: 'Структура документа', state: 'done', ac: ['AC-1'], runner: 'studio-mac' },
      { id: '#2', title: 'Доступы и роли', state: 'done', ac: ['AC-1', 'AC-2'], runner: 'studio-mac' },
      { id: '#3', title: 'Первые три шага', state: 'active', ac: ['AC-3'], runner: 'studio-mac' }
    ],
    checks: [
      { name: 'lint', tool: 'eslint', status: 'passed', exit: '0', dur: '5 с', attempt: '1' },
      { name: 'tests', tool: 'vitest', status: 'pending', exit: '—', dur: '—', attempt: '0' }
    ],
    files: [{ path: 'docs/onboarding.md', stat: '+96', kind: 'add' }],
    acceptance: [
      { id: 'AC-1', text: 'Документ объясняет доступы и роли', status: 'passed' },
      { id: 'AC-2', text: 'Есть команда подключения раннера', status: 'passed' },
      { id: 'AC-3', text: 'Первые шаги проверены на новом участнике', status: 'waiting' }
    ],
    dod: ['Документ прошёл вычитку', 'Ссылки рабочие'],
    specVersion: 'v2 · сегодня, 11:52', sha: '91c0de2',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '11:24', text: 'Собрал структуру: доступы, раннер, первые шаги. Пишу документ.' }
    ],
    events: [
      { t: '14:10', text: 'Задача #3 · первые три шага · запущена' },
      { t: '14:16', text: 'Документ создан: docs/onboarding.md' }
    ],
    specSummary: 'Короткий онбординг: доступы, подключение раннера и первые три шага по проекту.'
  },
  {
    id: 'i-queue', code: 'INT-141', title: 'Сжатие скриншотов при загрузке',
    statement: 'Сжимать скриншоты до загрузки в память проекта: сохранять читаемость текста и убирать лишний вес.',
    project: 'platform', author: 'Марина Ким', created: 'сегодня, 13:10', priority: 'normal',
    stageIndex: 4, status: 'queued', statusAge: '6 мин', updated: '6 мин назад',
    runner: null, branch: 'intentra/image-compress', progress: 18, activeTask: 1,
    next: 'Занять свободный слот сборки и сжать тестовый набор.',
    what: 'Ждёт свободный слот в очереди сборок. Ответы и запуск идут вне очереди.',
    job: null,
    queue: { pos: 2, wait: '≈ 8–15 мин', reason: 'Две задачи впереди' },
    plan: [
      { id: '#1', title: 'Пайплайн сжатия', state: 'done', ac: ['AC-1'], runner: 'macbook-antona' },
      { id: '#2', title: 'Проверка читаемости', state: 'queued', ac: ['AC-2'], runner: '—' }
    ],
    checks: [], files: [], acceptance: [],
    dod: ['Текст остаётся читаемым при 100%'],
    specVersion: 'v1 · сегодня, 13:22', sha: '7b3e0af',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '13:12', text: 'План готов: сжатие и проверка читаемости. Жду свободный слот на раннере.' }
    ],
    events: [{ t: '14:20', text: 'Задача #2 поставлена в очередь · позиция 2' }],
    specSummary: 'Сжатие скриншотов с проверкой читаемости текста; без потери мелких подписей.'
  },
  {
    id: 'i-failed', code: 'INT-131', title: 'Ретраи раннера после обрыва',
    statement: 'Если раннер теряет связь посреди задачи, работа должна перезапускаться с последнего шага, а не с начала.',
    project: 'platform', author: 'Виктор Лаптев', created: 'сегодня, 10:04', priority: 'high',
    stageIndex: 5, status: 'failed', statusAge: '32 мин', updated: '32 мин назад',
    runner: 'macbook-antona', branch: 'intentra/runner-retry', progress: 64, activeTask: 2,
    next: 'Исправить lint и повторить проверку. Попытка 2 из 3.',
    what: 'Проверка не прошла: lint. Найдено неиспользуемое объявление в runner.ts.',
    job: null,
    failure: { gate: 'lint', attempt: '2 из 3', text: 'Неиспользуемый импорт «retryDelay» в crates/runner/src/runner.rs.', file: 'crates/runner/src/runner.rs:42' },
    plan: [
      { id: '#1', title: 'Возобновление с последнего шага', state: 'done', ac: ['AC-1'], runner: 'macbook-antona' },
      { id: '#2', title: 'Политика повторов', state: 'active', ac: ['AC-2'], runner: 'macbook-antona' },
      { id: '#3', title: 'Тест обрыва связи', state: 'queued', ac: ['AC-3'], runner: '—' }
    ],
    checks: [
      { name: 'lint', tool: 'cargo clippy', status: 'failed', exit: '1', dur: '9 с', attempt: '2' },
      { name: 'tests', tool: 'cargo test', status: 'passed', exit: '0', dur: '31 с', attempt: '2' },
      { name: 'fmt', tool: 'cargo fmt', status: 'passed', exit: '0', dur: '2 с', attempt: '2' }
    ],
    files: [{ path: 'crates/runner/src/runner.rs', stat: '+58 −12', kind: 'mod' }],
    acceptance: [],
    dod: ['Повтор не теряет прогресс'],
    specVersion: 'v2 · сегодня, 10:40', sha: 'c5d11a4',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '10:06', text: 'Понял: возобновление с последнего шага и политика повторов. Собираю.' },
      { who: 'assistant', role: 'Ассистент', when: '13:54', text: 'Проверка упала второй раз: lint. Вывод остался на раннере — открыл находку в деталях.' }
    ],
    events: [
      { t: '13:54', text: 'Проверка lint упала · попытка 2 из 3' },
      { t: '13:55', text: 'Находка: неиспользуемый импорт · runner.rs:42' }
    ],
    specSummary: 'Возобновление работы с последнего шага после обрыва связи; ограниченное число повторов.'
  },
  {
    id: 'i-mobile', code: 'INT-137', title: 'Мобильная навигация: рельс и нижний бар',
    statement: 'Привести навигацию к целевому поведению: рельс на планшете слева, нижний бар на телефоне, детальные экраны — с «назад» и липким действием.',
    project: 'design', author: 'Марина Ким', created: 'сегодня, 09:12', priority: 'urgent',
    stageIndex: 6, status: 'acceptance', statusAge: '18 мин', updated: '18 мин назад',
    runner: 'studio-mac', branch: 'intentra/mobile-nav', progress: 100, activeTask: 6,
    next: 'Проверить критерии приёмки и принять результат.',
    what: 'Работа завершена, проверки пройдены. Ждёт приёмки.',
    job: null,
    plan: [
      { id: '#1', title: 'Рельс на планшете', state: 'done', ac: ['AC-1'], runner: 'studio-mac' },
      { id: '#2', title: 'Нижний бар и «Ещё»', state: 'done', ac: ['AC-2'], runner: 'studio-mac' },
      { id: '#3', title: 'Детальные экраны', state: 'done', ac: ['AC-3'], runner: 'studio-mac' },
      { id: '#4', title: 'Проверки 390 / 1024 / 1440', state: 'done', ac: ['AC-1', 'AC-2', 'AC-3'], runner: 'studio-mac' }
    ],
    checks: [
      { name: 'tests', tool: 'vitest', status: 'passed', exit: '0', dur: '42 с', attempt: '1' },
      { name: 'e2e', tool: 'playwright', status: 'passed', exit: '0', dur: '1 мин 18 с', attempt: '1' },
      { name: 'a11y', tool: 'axe', status: 'passed', exit: '0', dur: '9 с', attempt: '1' }
    ],
    files: [
      { path: 'src/shell/AppShell.tsx', stat: '+64 −18', kind: 'mod' },
      { path: 'src/shell/Rail.tsx', stat: '+38', kind: 'add' },
      { path: 'src/shell/BottomBar.tsx', stat: '+22 −6', kind: 'mod' },
      { path: 'src/styles/shell.css', stat: '+56 −12', kind: 'mod' },
      { path: 'e2e/pulse-shell.spec.ts', stat: '+31', kind: 'add' },
      { path: 'docs/capabilities/index.md', stat: '+3 −1', kind: 'mod' }
    ],
    acceptance: [
      { id: 'AC-1', text: 'На 1024 рельс слева, а не внизу справа', status: 'passed' },
      { id: 'AC-2', text: 'На 390 работают нижний бар и «Ещё»', status: 'passed' },
      { id: 'AC-3', text: 'Детальный экран даёт «назад» и липкое действие', status: 'passed' }
    ],
    dod: ['Все проверки зелёные', 'Нет горизонтального скролла на 390', 'Приёмка показывает сводку без содержимого кода'],
    specVersion: 'v4 · сегодня, 13:40', sha: 'e8b77d0',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '09:15', text: 'Собрал спецификацию и план. Начинаю с рельса, затем нижний бар.' },
      { who: 'assistant', role: 'Ассистент', when: '13:38', text: 'Готово: рельс слева, нижний бар, детальные экраны. Проверки пройдены, можно принимать.' }
    ],
    events: [
      { t: '13:31', text: 'Проверки пройдены: tests, e2e, a11y' },
      { t: '13:38', text: 'Приёмка готова' }
    ],
    specSummary: 'Рельс 72 px слева на планшете, нижний бар из пяти слотов на телефоне, детальные экраны с «назад» и липким действием.'
  },
  {
    id: 'i-search', code: 'INT-128', title: 'Поиск по памяти проекта',
    statement: 'Искать по решениям, правилам и фактам проекта: с источниками, свежестью и объяснением «почему так».',
    project: 'platform', author: 'Антон Соколов', created: 'вчера, 16:20', priority: 'normal',
    stageIndex: 4, status: 'paused', statusAge: '26 мин', updated: '26 мин назад',
    runner: 'macbook-antona', branch: 'intentra/memory-search', progress: 55, activeTask: 3,
    next: 'Продолжить после паузы: осталось подключить источники и пустой запрос.',
    what: 'Пауза вручную. Задача 3 из 5 — поиск по источникам.',
    job: null,
    plan: [
      { id: '#1', title: 'Индекс утверждений', state: 'done', ac: ['AC-1'], runner: 'macbook-antona' },
      { id: '#2', title: 'Свежесть и источник', state: 'done', ac: ['AC-2'], runner: 'macbook-antona' },
      { id: '#3', title: 'Поиск по источникам', state: 'active', ac: ['AC-3'], runner: 'macbook-antona' },
      { id: '#4', title: 'Пустой запрос', state: 'queued', ac: ['AC-3'], runner: '—' },
      { id: '#5', title: 'Проверки', state: 'queued', ac: ['AC-1', 'AC-2', 'AC-3'], runner: '—' }
    ],
    checks: [
      { name: 'typecheck', tool: 'tsc', status: 'passed', exit: '0', dur: '14 с', attempt: '1' }
    ],
    files: [{ path: 'src/memory/search.ts', stat: '+112 −24', kind: 'mod' }],
    acceptance: [
      { id: 'AC-1', text: 'Поиск отвечает по утверждениям проекта', status: 'waiting' },
      { id: 'AC-2', text: 'У результата видна свежесть и источник', status: 'waiting' },
      { id: 'AC-3', text: 'Пустой запрос показывает последние решения', status: 'waiting' }
    ],
    dod: ['Поиск не показывает устаревшее без пометки'],
    specVersion: 'v2 · вчера, 17:02', sha: 'a1b90f3',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '16:22', text: 'Начинаю с индекса утверждений, затем источники и пустой запрос.' }
    ],
    events: [{ t: '13:59', text: 'Работа поставлена на паузу вручную' }],
    specSummary: 'Поиск по утверждениям памяти с источником и свежестью; пустой запрос показывает последние решения.'
  },
  {
    id: 'i-done', code: 'INT-122', title: 'Тёмная тема в PWA',
    statement: 'Тёмная тема по умолчанию, светлая — равноправный режим; обе проходят контраст AA, выбор сохраняется.',
    project: 'design', author: 'Антон Соколов', created: '2 декабря, 11:00', priority: 'normal',
    stageIndex: 6, status: 'accepted', statusAge: '2 дня', updated: '2 дня назад',
    runner: 'studio-mac', branch: 'intentra/dark-theme', progress: 100, activeTask: 4,
    next: 'Эпизод записан в память проекта.',
    what: 'Принят 7 декабря, 09:18. Ветка осталась на раннере.',
    job: null,
    plan: [
      { id: '#1', title: 'Тёмные токены', state: 'done', ac: ['AC-1'], runner: 'studio-mac' },
      { id: '#2', title: 'Светлый режим', state: 'done', ac: ['AC-2'], runner: 'studio-mac' }
    ],
    checks: [
      { name: 'contrast', tool: 'tokens', status: 'passed', exit: '0', dur: '4 с', attempt: '1' },
      { name: 'e2e', tool: 'playwright', status: 'passed', exit: '0', dur: '58 с', attempt: '1' }
    ],
    files: [
      { path: 'src/styles/tokens.css', stat: '+88 −32', kind: 'mod' },
      { path: 'src/styles/app.css', stat: '+24 −18', kind: 'mod' },
      { path: 'src/pwa/theme.ts', stat: '+16', kind: 'add' }
    ],
    acceptance: [
      { id: 'AC-1', text: 'Тёмная тема по умолчанию', status: 'passed' },
      { id: 'AC-2', text: 'Светлая тема проходит AA в обеих темах', status: 'passed' }
    ],
    dod: ['Контраст проверен в обеих темах'],
    specVersion: 'v2 · 3 декабря, 15:20', sha: '2d9c4b1',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '09:20', text: 'Готово. Обе темы проверены, контраст AA.' }
    ],
    events: [{ t: '09:18', text: 'Принято: тёмная тема в PWA' }],
    specSummary: 'Тёмная тема — режим по умолчанию; светлая равноправна и проходит AA.'
  },
  {
    id: 'i-notion', code: 'INT-136', title: 'Экспорт в Notion',
    statement: 'Отдавать принятые интенты и решения в Notion: страница на проект, база с решениями и ссылками.',
    project: 'design', author: 'Лена Ким', created: 'сегодня, 12:02', priority: 'normal',
    stageIndex: 2, status: 'working', statusAge: '40 мин', updated: '7 мин назад',
    runner: 'studio-mac', branch: 'intentra/notion-export', progress: 22, activeTask: 0,
    next: 'Дождаться вердикта критика по спецификации.',
    what: 'Спецификация у критика. Исполнение начнётся после вердикта.',
    job: { name: 'критик спецификации', detail: 'проверяет критерии и границы', elapsed: '1 мин 06 с' },
    plan: [],
    checks: [], files: [], acceptance: [],
    dod: [],
    specVersion: 'v1 · сегодня, 13:58', sha: '6a0f2d9',
    questions: [], messages: [
      { who: 'assistant', role: 'Ассистент', when: '12:04', text: 'Спецификация готова, отдал критику. План соберу после вердикта.' }
    ],
    events: [{ t: '14:12', text: 'Спецификация отправлена критику' }],
    specSummary: 'Экспорт принятых интентов и решений в Notion: страница проекта и база решений.'
  }
];

INITIAL_INTENTS.push({
  id: 'i-release', code: 'INT-140', title: 'Релиз 2026.12: выкладка и миграции',
  statement: 'Выложить релиз 2026.12: миграции backend, контракт api и обновление infra. Одна общая приёмка по трём проектам.',
  workspace: 'platform', projects: ['backend', 'api', 'infra'], project: 'backend', activeProject: 'backend',
  author: 'Марина Ким', created: 'сегодня, 08:40', priority: 'urgent',
  stageIndex: 6, status: 'acceptance', statusAge: '26 мин', updated: '26 мин назад',
  runner: 'macbook-antona', branch: 'release/2026.12', progress: 100, activeTask: 4,
  next: 'Проверить критерии и принять релиз одной общей приёмкой.',
  what: 'Работа завершена, проверки пройдены по трём проектам. Ждёт общей приёмки.',
  job: null, queue: null,
  plan: [
    { id: '#1', project: 'backend', title: 'Миграции схемы', state: 'done', ac: ['AC-1'], runner: 'macbook-antona' },
    { id: '#2', project: 'backend', title: 'Флаги релиза', state: 'done', ac: ['AC-1'], runner: 'macbook-antona' },
    { id: '#3', project: 'api', title: 'Контракт релиза', state: 'done', ac: ['AC-2'], runner: 'ci-builder' },
    { id: '#4', project: 'infra', title: 'Выкладка и откат', state: 'done', ac: ['AC-3'], runner: 'studio-mac' }
  ],
  checks: [
    { name: 'migrations', tool: 'psql', project: 'backend', status: 'passed', exit: '0', dur: '12 с', attempt: '1' },
    { name: 'contract', tool: 'openapi', project: 'api', status: 'passed', exit: '0', dur: '4 с', attempt: '1' },
    { name: 'deploy', tool: 'compose', project: 'infra', status: 'passed', exit: '0', dur: '38 с', attempt: '1' }
  ],
  files: [
    { path: 'drizzle/0042_release.sql', stat: '+48', kind: 'add', project: 'backend' },
    { path: 'openapi/release.json', stat: '+12 −4', kind: 'mod', project: 'api' },
    { path: 'compose/release.yml', stat: '+22 −6', kind: 'mod', project: 'infra' }
  ],
  acceptance: [
    { id: 'AC-1', project: 'backend', text: 'Миграции применяются без потерь', status: 'passed' },
    { id: 'AC-2', project: 'api', text: 'Контракт совместим с клиентами', status: 'passed' },
    { id: 'AC-3', project: 'infra', text: 'Откат проверен на staging', status: 'passed' }
  ],
  dod: ['Миграции проверены на копии', 'Контракт проходит обратную совместимость', 'Откат измерен'],
  specVersion: 'v3 · сегодня, 09:20', sha: 'b9d22e1',
  questions: [],
  messages: [
    { who: 'assistant', role: 'Ассистент', when: '08:42', text: 'Распределил релиз: миграции в backend, контракт в api, выкладка в infra.' },
    { who: 'assistant', role: 'Ассистент', when: '13:12', text: 'Проверки зелёные по трём проектам. Собрал одну общую приёмку.' }
  ],
  events: [
    { t: '13:10', text: 'Проверки пройдены: backend, api, infra' },
    { t: '13:12', text: 'Собрана общая приёмка по трём проектам' }
  ],
  specSummary: 'Релиз 2026.12: миграции backend, контракт api и выкладка infra, с одной общей приёмкой.'
});

const INTENT_SCOPE = {
  'i-markdown': { workspace: 'platform', projects: ['backend', 'api', 'web'] },
  'i-draft': { workspace: 'design', projects: ['tokens'] },
  'i-onboarding': { workspace: 'platform', projects: ['backend'] },
  'i-queue': { workspace: 'platform', projects: ['web'] },
  'i-failed': { workspace: 'platform', projects: ['api'] },
  'i-mobile': { workspace: 'design', projects: ['components'] },
  'i-search': { workspace: 'platform', projects: ['backend'] },
  'i-done': { workspace: 'design', projects: ['tokens'] },
  'i-notion': { workspace: 'design', projects: ['docs'] },
  'i-release': { workspace: 'platform', projects: ['backend', 'api', 'infra'] }
};

INITIAL_INTENTS.forEach(it => {
  const meta = INTENT_SCOPE[it.id];
  it.workspace = meta.workspace;
  it.scopeConfirmed = it.scopeConfirmed !== false;
  it.projects = meta.projects.slice();
  it.project = it.projects[0];
  it.plan = it.plan.map(t => ({ ...t, project: t.project || it.project }));
  it.checks = it.checks.map(c => ({ ...c, project: c.project || it.project }));
  it.acceptance = it.acceptance.map(a => ({ ...a, project: a.project || it.project }));
  it.files = it.files.map(f => ({ ...f, project: f.project || it.project }));
});

const markdown = INITIAL_INTENTS.find(i => i.id === 'i-markdown');
markdown.scopeConfirmed = false;
markdown.plan = [
  { id: '#1', project: 'backend', title: 'Схема выгрузки и путь файла', state: 'done', ac: ['AC-1', 'AC-4'], runner: 'macbook-antona' },
  { id: '#2', project: 'backend', title: 'Парсер Markdown и индекс', state: 'active', ac: ['AC-1', 'AC-2'], runner: 'macbook-antona' },
  { id: '#3', project: 'api', title: 'Endpoint экспорта и контракт', state: 'queued', ac: ['AC-2'], runner: 'ci-builder' },
  { id: '#4', project: 'web', title: 'Кнопка «Выгрузить»', state: 'queued', ac: ['AC-3'], runner: null },
  { id: '#5', project: 'web', title: 'Индикатор прогресса', state: 'queued', ac: ['AC-3'], runner: null }
];
markdown.checks = [
  { name: 'lint', tool: 'eslint', project: 'backend', status: 'passed', exit: '0', dur: '6 с', attempt: '1' },
  { name: 'typecheck', tool: 'tsc', project: 'backend', status: 'passed', exit: '0', dur: '14 с', attempt: '1' },
  { name: 'tests', tool: 'vitest', project: 'api', status: 'passed', exit: '0', dur: '22 с', attempt: '1' },
  { name: 'contract', tool: 'openapi', project: 'api', status: 'passed', exit: '0', dur: '4 с', attempt: '1' },
  { name: 'markdownlint', tool: 'markdownlint', project: 'web', status: 'blocked', exit: '—', dur: '—', attempt: '0' }
];
markdown.acceptance = [
  { id: 'AC-1', project: 'backend', text: 'Файл Markdown создаётся в папке проекта', status: 'passed' },
  { id: 'AC-4', project: 'backend', text: 'Файл проходит markdownlint', status: 'passed' },
  { id: 'AC-2', project: 'api', text: 'Экспорт доступен по контракту API', status: 'passed' },
  { id: 'AC-3', project: 'web', text: 'Кнопка выгрузки и прогресс работают', status: 'waiting' }
];
markdown.files = [
  { path: 'docs/exports/intents.md', stat: '+84', kind: 'add', project: 'backend' },
  { path: 'src/exporter.ts', stat: '+126 −18', kind: 'mod', project: 'backend' },
  { path: 'src/routes/export.ts', stat: '+48 −6', kind: 'mod', project: 'api' },
  { path: 'src/pages/ExportButton.tsx', stat: '+62', kind: 'add', project: 'web' },
  { path: 'src/components/ExportProgress.tsx', stat: '+41', kind: 'add', project: 'web' },
  { path: 'docker-compose.yml', stat: '+6 −2', kind: 'mod', project: 'infra' }
];
markdown.questions.unshift({
  id: 'q3',
  title: 'Какие проекты затронуть?',
  why: 'Ассистент определил backend, api и web по намерению. Подтвердите состав, чтобы план распределил задачи.',
  options: [
    { value: 'scope3', label: 'backend, api и web', desc: '3 проекта · рекомендованный состав.', rec: true },
    { value: 'scope2', label: 'Только backend и api', desc: 'Без интерфейса: выгрузка только по API.' },
    { value: 'scope4', label: 'Весь workspace: 4 проекта', desc: 'Добавит infra и проверку выкладки.' }
  ]
});
markdown.what = 'Состав проектов ещё не подтверждён. Три вопроса открывают план и распределение.';
markdown.next = 'Подтвердить состав и распределить задачи.';
markdown.job = null;
markdown.runner = null;
markdown.branch = null;
markdown.activeTask = 0;
markdown.activeProject = null;
markdown.specSummary = 'Один Markdown-файл на интент и общий индекс. Backend пишет файл, api отдаёт контракт, web показывает кнопку и прогресс.';
markdown.messages[0].text = 'Понял. Предлагаю распределить работу по backend, api и web. Уточнил три решения, чтобы не переделывать выгрузку.';

const MEMORY = [
  { type: 'Решение', text: 'Экспорт Markdown сохраняется в docs/exports проекта.', date: 'сегодня', freshness: 'свежо', workspace: 'platform', project: 'backend', projects: ['backend'], source: 'INT-142 · ответ на вопрос 1', fresh: true },
  { type: 'Правило', text: 'Публичный API меняется только с обратной совместимостью.', date: '28 ноября', freshness: 'свежо', workspace: 'platform', project: 'api', projects: ['api'], source: 'INT-128 · приёмка', fresh: true },
  { type: 'Факт', text: 'Локальный раннер хранит код; центр получает только статусы и сводки.', date: '18 ноября', freshness: 'устарело', workspace: 'platform', project: 'infra', projects: ['infra'], source: 'ADR-0003 · граница приватности', fresh: false },
  { type: 'Решение', text: 'Тёмная тема — режим по умолчанию; светлая равноправна и проходит AA.', date: '7 декабря', freshness: 'свежо', workspace: 'design', project: 'tokens', projects: ['tokens'], source: 'INT-122 · приёмка', fresh: true },
  { type: 'Эпизод', text: 'Проверка lint падала дважды из-за неиспользуемого импорта.', date: '3 декабря', freshness: 'не проверено', workspace: 'platform', project: 'api', projects: ['api'], source: 'INT-119 · журнал', fresh: false },
  { type: 'Правило', text: 'Диалоги открываются только для разрушительных или блокирующих решений.', date: '5 декабря', freshness: 'свежо', workspace: 'design', project: 'components', projects: ['components'], source: 'UX-контракт · решение', fresh: true },
  { type: 'Факт', text: 'На 1024 px навигация — рельс 72 px слева.', date: '7 декабря', freshness: 'свежо', workspace: 'design', project: 'components', projects: ['components'], source: 'INT-137 · критерий AC-1', fresh: true }
];

const AGENTS = [
  { name: 'Исследователь', role: 'Разбирает задачу и контекст проекта', skills: ['контекст', 'поиск', 'источники'], enabled: true, updated: '2 дня назад', runs: '8 запусков' },
  { name: 'Планировщик', role: 'Собирает спецификацию и план работ', skills: ['спецификация', 'план', 'критерии'], enabled: true, updated: 'сегодня', runs: '14 запусков' },
  { name: 'Критик', role: 'Проверяет спецификацию до исполнения', skills: ['границы', 'критерии', 'риски'], enabled: true, updated: '4 дня назад', runs: '11 запусков' },
  { name: 'Исполнитель', role: 'Пишет код на вашем раннере', skills: ['код', 'тесты', 'ветки'], enabled: true, updated: 'сегодня', runs: '23 запуска' },
  { name: 'Проверяющий', role: 'Запускает проверки и собирает доказательства', skills: ['проверки', 'сводка', 'находки'], enabled: true, updated: 'вчера', runs: '19 запусков' }
];

const JOURNAL = [
  { icon: 'checkCircle', title: 'Принят: Мобильная навигация', meta: 'Дизайн-система · components · INT-137', workspace: 'design', projects: ['components'], when: 'сегодня, 13:38', day: 'Сегодня', state: 'решено', href: '#/intents/i-mobile' },
  { icon: 'message', title: 'Ответ получен: путь выгрузки', meta: 'Платформа · backend, api, web · INT-142', workspace: 'platform', projects: ['backend', 'api', 'web'], when: 'сегодня, 12:50', day: 'Сегодня', state: 'решено', href: '#/intents/i-markdown' },
  { icon: 'checkCircle', title: 'Принят: Тёмная тема в PWA', meta: 'Дизайн-система · tokens · INT-122', workspace: 'design', projects: ['tokens'], when: '7 декабря, 09:18', day: '7 декабря', state: 'решено', href: '#/intents/i-done' },
  { icon: 'runners', title: 'Раннер вернулся онлайн', meta: 'Платформа · infra · studio-mac', workspace: 'platform', projects: ['infra'], when: '6 декабря, 18:42', day: '6 декабря', state: 'прочитано', href: '#/runners' },
  { icon: 'alert', title: 'Проверка пройдена со второй попытки', meta: 'Платформа · api · INT-119', workspace: 'platform', projects: ['api'], when: '3 декабря, 16:20', day: '3 декабря', state: 'прочитано', href: '#/intents/i-failed' },
  { icon: 'checkCircle', title: 'Принят: Экспорт в Notion', meta: 'Дизайн-система · docs · INT-120', workspace: 'design', projects: ['docs'], when: '2 декабря, 11:04', day: '2 декабря', state: 'решено', href: '#/intents/i-notion' }
];

const TIMEZONES = ['Europe/Moscow', 'Europe/Lisbon', 'Europe/Berlin', 'Europe/Belgrade', 'Asia/Tbilisi', 'Asia/Yerevan', 'Asia/Almaty', 'Asia/Tokyo', 'America/New_York', 'America/Los_Angeles', 'UTC'];
const ROLE_META = {
  owner: { label: 'Владелец', short: 'владелец', canManage: true },
  editor: { label: 'Редактор', short: 'редактор', canManage: false },
  viewer: { label: 'Наблюдатель', short: 'наблюдатель', canManage: false },
  admin: { label: 'Администратор', short: 'администратор', canManage: false },
  nonmember: { label: 'Не участник', short: 'не участник', canManage: false }
};
const roleLabel = () => (ROLE_META[state.role] || ROLE_META.owner).label;
const canManageWorkspace = () => state.role === 'owner';

/* ---------- State ---------- */
const URLQ = new URLSearchParams(location.search);
const state = {
  frame: ['desktop', 'tablet', 'phone'].includes(URLQ.get('frame')) ? URLQ.get('frame') : 'desktop',
  theme: URLQ.get('theme') === 'light' ? 'light' : 'dark',
  role: ['owner', 'editor', 'viewer', 'admin', 'nonmember'].includes(URLQ.get('role')) ? URLQ.get('role') : (URLQ.get('viewer') === '1' ? 'viewer' : 'owner'),
  viewer: ['viewer', 'nonmember'].includes(URLQ.get('role')) || URLQ.get('viewer') === '1',
  scenario: ['empty', 'error', 'offline'].includes(URLQ.get('scenario')) ? URLQ.get('scenario') : 'normal',
  surfaceState: ['loading', 'empty', 'error', 'offline', 'stale', 'readonly', 'success'].includes(URLQ.get('state')) ? URLQ.get('state') : null,
  surfaceStateOverride: null,
  workspace: URLQ.get('workspace') === 'design' ? 'design' : 'platform',
  project: 'backend',
  projectFilter: 'all',
  projectsQuery: '',
  projectsFilter: 'all',
  projectRunnerPolicy: 'auto',
  workFilter: 'all',
  workSearch: '',
  createText: '',
  createPriority: 'normal',
  createScope: 'auto',
  createError: null,
  connectProject: null,
  inviteRole: 'Редактор',
  memberRoleDraft: 'Редактор',
  priorityTarget: null,
  priorityPos: null,
  memoryIndex: 0,
  journalFilter: 'all',
  layoutAudit: null,
  scrollPositions: {},
  currentKey: null,
  animateNext: null,
  frameWidthOverride: parseInt(URLQ.get('w'), 10) || null,
  answers: {},
  answerTexts: {},
  seen: {},
  notificationArchive: [],
  decisions: {},
  composer: {},
  intents: INITIAL_INTENTS.map(i => ({ ...i, messages: i.messages.slice(), plan: i.plan.slice(), checks: i.checks.slice(), files: i.files.slice(), acceptance: i.acceptance.slice(), events: i.events.slice(), questions: (i.questions || []).slice() })),
  memory: MEMORY.slice(),
  members: JSON.parse(JSON.stringify(MEMBERS)),
  agents: AGENTS.map(a => ({ ...a, skills: a.skills.slice() })),
  runnerData: RUNNERS.map(r => ({ ...r })),
  pop: null,
  palette: false,
  paletteQuery: '',
  paletteIndex: 0,
  dialog: null,
  dialogIntent: null,
  sheet: null,
  sheetIntent: null,
  sheetMember: null,
  editingAgent: null,
  toastSeq: 0,
  toasts: [],
  settings: {
    motion: true, tz: 'Europe/Moscow', lang: 'ru', density: 'comfortable', theme: 'dark',
    channels: {
      questions: { push: true, telegram: true, email: false },
      acceptance: { push: true, telegram: false, email: true },
      failed: { push: true, telegram: true, email: false },
      runner: { push: true, telegram: false, email: false },
      invite: { push: false, telegram: false, email: true }
    },
    quiet: true, quietFrom: '22:00', quietTo: '08:00', pushPermission: 'granted',
    device: 'iPhone · Safari', install: true
  },
  attentionOpen: false,
  memoryFilter: 'all',
  memoryQuery: '',
  tzQuery: '',
  audit: URLQ.get('audit') === '1',
  initialized: false,
  currentPath: null
};

/* ---------- Utils ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, few, many) => {
  n = Math.abs(n) % 100;
  const d = n % 10;
  if (n > 10 && n < 20) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
};
const getProject = key => PROJECTS.find(p => p.key === key) || PROJECTS[0];
const getWorkspace = key => WORKSPACES.find(w => w.key === key) || WORKSPACES[0];
const workspaceProjects = (key = state.workspace) => PROJECTS.filter(p => p.workspace === key);
const workspaceIntents = (key = state.workspace) => state.intents.filter(i => i.workspace === key);
const workspaceRunners = (key = state.workspace) => state.runnerData.filter(r => r.workspace === key);
const projectHasRunner = (projectKey) => state.runnerData.some(r => r.project === projectKey);
const projectHasOnlineRunner = (projectKey) => state.runnerData.some(r => r.project === projectKey && r.status !== 'offline');
const intentProjects = it => (it && it.projects && it.projects.length ? it.projects : [it.project]).filter(Boolean);
const scopeIsConfirmed = it => !!it && it.scopeConfirmed !== false;
const scopeChips = (it, max = 3) => {
  if (!scopeIsConfirmed(it)) return `<span class="chip"><span class="avatar avatar--mint avatar--sm" aria-hidden="true">${icon('agents')}</span>Ассистент определит</span>`;
  const projects = intentProjects(it);
  const shown = projects.slice(0, max);
  return shown.map(k => `<span class="project-chip">${projectAvatar(k, 'avatar--sm')}<span>${esc(getProject(k).name)}</span></span>`).join('') +
    (projects.length > max ? `<span class="project-chip project-chip--more">+${projects.length - max}</span>` : '');
};
const workspaceChipText = () => {
  const w = getWorkspace(state.workspace);
  const n = w.projects.length;
  return `Пространство: ${w.name} · ${n} ${plural(n, 'проект', 'проекта', 'проектов')}`;
};
const projectFilterText = () => {
  const n = workspaceProjects().length;
  return state.projectFilter === 'all' ? 'Все' : getProject(state.projectFilter).name;
};
const getIntent = id => state.intents.find(i => i.id === id);
const getRunner = id => state.runnerData.find(r => r.id === id);
const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avatar = (name, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(name))}</span>`;
const projectAvatar = (key, cls = '') => {
  const p = getProject(key);
  return `<span class="avatar avatar--project ${cls}" aria-hidden="true">${esc(p.short)}</span>`;
};
const stageName = it => STAGES[it.stageIndex] || 'Приём';
const statusMeta = (it) => ({
  draft: { label: 'Обсуждение', tone: 'memory', pulse: false },
  waiting: { label: 'Ждёт ответа', tone: 'wait', pulse: false },
  working: { label: 'Идёт исполнение', tone: 'live', pulse: true },
  queued: { label: 'Ждёт свободный слот', tone: 'wait', pulse: false },
  failed: { label: 'Проверка не прошла', tone: 'danger', pulse: false },
  acceptance: { label: 'Ждёт приёмки', tone: 'wait', pulse: false },
  paused: { label: 'Пауза', tone: 'idle', pulse: false },
  accepted: { label: 'Принят', tone: 'success', pulse: false },
  cancelled: { label: 'Отменён', tone: 'idle', pulse: false }
}[it.status] || { label: 'Неизвестно', tone: 'idle', pulse: false });
const statusDot = (it, cls = '') => {
  const m = statusMeta(it);
  return `<span class="dot dot--${m.tone}${m.pulse ? ' dot--pulse' : ''} ${cls}" aria-hidden="true"></span>`;
};
const statusLine = (it, extra = '') => {
  const m = statusMeta(it);
  return `<span class="status status--${m.tone}">${statusDot(it)}<span class="status__text">${esc(m.label)}</span>${extra ? `<span class="faint">${esc(extra)}</span>` : ''}</span>`;
};
const rowStatusLabel = (it) => ({
  draft: 'Обсуждение', waiting: 'Ждёт ответа', working: 'В работе', queued: 'В очереди',
  failed: 'Сбой', acceptance: 'Ждёт приёмки', paused: 'Пауза', accepted: 'Принят', cancelled: 'Отменён'
}[it.status] || 'Неизвестно');
const dot = (tone = 'idle', pulse = false) => `<span class="dot dot--${tone}${pulse ? ' dot--pulse' : ''}" aria-hidden="true"></span>`;
const statusWord = (tone, word) => `<span class="status status--${tone}">${dot(tone)}<span class="status__text">${esc(word)}</span></span>`;
const priorityMeta = {
  low: { label: 'Низкий' }, normal: { label: 'Обычный' }, high: { label: 'Высокий' }, urgent: { label: 'Срочный' }
};
const priorityLevels = ['urgent', 'high', 'normal', 'low'];
const priorityConsequences = {
  urgent: 'Вперёд всей очереди',
  high: 'Раньше обычных',
  normal: 'В порядке очереди',
  low: 'После обычных'
};
const priorityWord = p => (priorityMeta[p] ? priorityMeta[p].label : 'Обычный');
const priorityGlyph = p => {
  if (p === 'urgent') return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10l5-5 5 5"/><path d="M5 15l5-5 5 5"/></svg>`;
  if (p === 'high') return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 13l5-5 5 5"/></svg>`;
  if (p === 'low') return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7l5 5 5-5"/></svg>`;
  return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8.5h10"/><path d="M5 12.5h10"/></svg>`;
};
const priorityIcon = (p, cls = '') => {
  const label = priorityWord(p);
  return `<span class="priority-icon priority-icon--${p} ${cls}" role="img" aria-label="Приоритет: ${label}" title="Приоритет: ${label}">${priorityGlyph(p)}</span>`;
};
const priorityMark = (p) => priorityIcon(p, 'priority-icon--inline');
const priorityTriggerOpen = (kind, id) => (state.pop === 'priority' || state.sheet === 'priority') && state.priorityTarget && state.priorityTarget.kind === kind && (kind === 'create' || state.priorityTarget.id === id);
const priorityTooltip = p => `Приоритет: ${priorityWord(p)}. Нажмите, чтобы изменить.`;
const priorityChip = (value, action = 'open-priority', intentId = '', kind = 'intent') => {
  const label = priorityWord(value);
  const attrs = `${intentId ? ` data-intent="${esc(intentId)}"` : ''} data-priority-trigger="${esc(kind === 'create' ? 'create' : intentId)}"`;
  if (state.viewer) return `<span class="priority-chip priority-chip--static" title="${esc(priorityTooltip(value))}">${priorityIcon(value)}<span class="priority-chip__word">${esc(label)}</span></span>`;
  return `<button class="priority-chip" type="button" data-action="${action}"${attrs} aria-haspopup="menu" aria-expanded="${priorityTriggerOpen(kind, intentId)}" aria-label="${esc(priorityTooltip(value))}" title="${esc(priorityTooltip(value))}">${priorityIcon(value)}<span class="priority-chip__word">${esc(label)}</span>${icon('chevronDown')}</button>`;
};
const priorityHit = (it) => {
  if (state.viewer) return `<span class="priority-hit priority-hit--static" title="${esc(priorityTooltip(it.priority))}">${priorityIcon(it.priority)}</span>`;
  return `<button class="priority-hit" type="button" data-action="open-priority" data-intent="${esc(it.id)}" data-priority-trigger="${esc(it.id)}" aria-haspopup="menu" aria-expanded="${priorityTriggerOpen('intent', it.id)}" aria-label="${esc(priorityTooltip(it.priority))}" title="${esc(priorityTooltip(it.priority))}">${priorityIcon(it.priority)}</button>`;
};
const priorityControl = (it) => priorityChip(it.priority, 'open-priority', it.id, 'intent');
const priorityControlCreate = () => priorityChip(state.createPriority, 'open-create-priority', '', 'create');
const projectChip = (key, cls = '') => {
  const p = getProject(key);
  return `<span class="chip ${cls}">${projectAvatar(key)}${esc(p.name)}</span>`;
};
const memberChip = (name, cls = '') => `<span class="row" style="gap:6px">${avatar(name, 'avatar--sm')}<span>${esc(name)}</span></span>`;

function bucketOf(it) {
  if (['waiting', 'failed', 'acceptance'].includes(it.status)) return 'needs';
  if (it.status === 'queued') return 'queued';
  if (['working', 'draft', 'paused'].includes(it.status)) return 'working';
  return 'done';
}
function counts() {
  const list = workspaceIntents();
  const c = { all: list.length, needs: 0, working: 0, queued: 0, done: 0 };
  list.forEach(it => { c[bucketOf(it)] += 1; });
  return c;
}
function openQuestionCount() {
  return workspaceIntents().reduce((n, it) => n + (it.status === 'waiting' ? (it.questions || []).length : 0), 0);
}
function onlineRunners() { return workspaceRunners().filter(r => r.status !== 'offline'); }
function freeSlotCount() {
  return onlineRunners().reduce((n, r) => n + Math.max(0, r.slots - r.busy - r.reserved), 0);
}
function activeAttention() {
  if (state.scenario === 'empty') return [];
  const items = [];
  workspaceIntents().forEach(it => {
    const scope = scopeIsConfirmed(it) ? intentProjects(it).map(k => getProject(k).name).join(', ') : 'проекты определит ассистент';
    if (it.status === 'waiting') items.push({ id: 'questions:' + it.id, kind: 'questions', tone: 'warning', icon: 'message', label: 'Нужен ответ', title: `${it.questions.length} ${plural(it.questions.length, 'вопрос', 'вопроса', 'вопросов')} ${plural(it.questions.length, 'ждёт', 'ждут', 'ждут')} ответа`, intent: it, meta: `${getWorkspace(it.workspace).name} · ${scope} · ${it.title}`, age: it.statusAge });
    if (it.status === 'acceptance') items.push({ id: 'acceptance:' + it.id, kind: 'acceptance', tone: 'info', icon: 'checkCircle', label: 'Приёмка', title: 'Готова приёмка', intent: it, meta: `${getWorkspace(it.workspace).name} · ${scope} · ${it.title}`, age: it.statusAge });
    if (it.status === 'failed') items.push({ id: 'failed:' + it.id, kind: 'failed', tone: 'danger', icon: 'alert', label: 'Сбой', title: 'Проверка не прошла', intent: it, meta: `${getWorkspace(it.workspace).name} · ${scope} · ${it.title}`, age: it.statusAge });
  });
  workspaceProjects().forEach(p => {
    const hasWork = workspaceIntents().some(it => intentProjects(it).includes(p.key) && !['accepted', 'cancelled'].includes(it.status));
    if (hasWork && !projectHasRunner(p.key)) {
      items.push({ id: 'missing-runner:' + p.key, kind: 'missing-runner', tone: 'warning', icon: 'server', label: 'Раннер', title: `Нужен раннер проекта ${p.name}`, projectKey: p.key, meta: `${getWorkspace(state.workspace).name} · ${p.name}`, age: 'нет машины' });
    }
  });
  return items;
}
function unseenAttention() {
  return activeAttention().filter(item => !state.seen[item.id]);
}
function notificationArchiveUpsert(item, stateLabel) {
  if (!item) return;
  let entry = state.notificationArchive.find(n => n.id === item.id);
  if (!entry) {
    entry = { id: item.id, icon: item.icon, title: item.title, meta: item.meta || '', when: 'только что', day: 'Сегодня', state: stateLabel, href: attentionHref(item), workspace: item.intent ? item.intent.workspace : state.workspace, projects: item.intent ? intentProjects(item.intent) : (item.projectKey ? [item.projectKey] : []) };
    state.notificationArchive.unshift(entry);
  } else {
    entry.state = stateLabel;
    entry.when = 'только что';
    entry.day = 'Сегодня';
    entry.meta = item.meta || entry.meta;
    entry.title = item.title || entry.title;
    entry.workspace = item.intent ? item.intent.workspace : state.workspace;
    entry.projects = item.intent ? intentProjects(item.intent) : (item.projectKey ? [item.projectKey] : []);
    entry.href = attentionHref(item);
  }
}
function markNotificationSeen(id) {
  const item = activeAttention().find(i => i.id === id);
  if (!item) return;
  state.seen[id] = true;
  state.pop = null;
  state.toasts = state.toasts.filter(t => t.notifyId !== id);
  notificationArchiveUpsert(item, 'прочитано');
  announce('Уведомление открыто');
}
function resolveNotificationForIntent(intentId) {
  const item = activeAttention().find(i => i.kind !== 'runner' && i.intent && i.intent.id === intentId);
  if (item) notificationArchiveUpsert(item, 'решено');
}
function attentionHref(item) {
  if (item.kind === 'questions') return `#/intents/${item.intent.id}?q=${item.intent.questions[0].id}`;
  if (item.kind === 'acceptance') return `#/intents/${item.intent.id}?panel=acceptance`;
  if (item.kind === 'failed') return `#/intents/${item.intent.id}?panel=execution&task=t2`;
  if (item.kind === 'missing-runner') return '#/runners';
  return '#/runners';
}
function attentionAction(item) {
  return item.kind === 'questions' ? 'Ответить' : item.kind === 'acceptance' ? 'Открыть' : item.kind === 'failed' ? 'Разобрать' : 'Подключить';
}
function announce(text) { const el = document.getElementById('live'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30); } }
function renderToasts() {
  const el = document.querySelector('.toasts');
  if (!el) { render(); return; }
  el.outerHTML = toastsHTML();
}
function toast(title, sub = '') {
  const id = ++state.toastSeq;
  state.toasts.push({ id, title, sub });
  state.toasts = state.toasts.slice(-3);
  renderToasts();
  setTimeout(() => {
    state.toasts = state.toasts.filter(t => t.id !== id);
    renderToasts();
  }, 4600);
}

/* ---------- Router ---------- */
function parseRoute() {
  let raw = location.hash.replace(/^#/, '');
  if (!raw) raw = '/';
  const [path, qs] = raw.split('?');
  return { path, params: new URLSearchParams(qs || '') };
}
function navigate(path) {
  const next = path.startsWith('#') ? path : '#' + path;
  if (location.hash === next) { render(); return; }
  location.hash = next;
  // The hashchange event normally re-renders; render now as well so a demo-menu
  // action cannot be swallowed by a menu close or a missed event in file://.
  render();
}
function classify(path) {
  const parts = path.split('/').filter(Boolean);
  const base = { path, parts, active: '', root: false, detail: false, title: '' };
  if (path === '/') return { ...base, kind: 'landing', title: 'Intentra' };
  if (parts[0] === 'work') return { ...base, kind: 'work', active: 'work', root: true, title: 'Работа' };
  if (parts[0] === 'intents') {
    const isTask = parts[2] === 'tasks';
    const isIntent = !!parts[1];
    if (!isIntent) return { ...base, kind: 'work', active: 'work', root: true, title: 'Работа' };
    return { ...base, kind: 'intent', active: 'work', detail: true, intentId: parts[1], taskId: isTask ? parts[3] : null, title: 'Интент' };
  }
  if (parts[0] === 'projects' && parts[1] === 'new') return { ...base, kind: 'project-new', active: 'projects', detail: true, title: 'Новый проект' };
  if (parts[0] === 'projects') {
    if (!parts[1]) return { ...base, kind: 'projects', active: 'projects', root: true, title: 'Проекты' };
    return { ...base, kind: 'project', active: 'projects', detail: true, projectKey: parts[1], section: parts[2] || 'overview', title: 'Проект' };
  }
  if (parts[0] === 'runners') return { ...base, kind: 'runners', active: 'runners', root: true, title: 'Раннеры' };
  if (parts[0] === 'memory') return { ...base, kind: 'memory', active: 'memory', root: true, title: 'Память' };
  if (parts[0] === 'notifications') return { ...base, kind: 'notifications', active: 'more', root: true, title: 'Журнал' };
  if (parts[0] === 'workspace') return { ...base, kind: 'workspace', active: '', root: true, title: 'Пространство' };
  if (parts[0] === 'settings') {
    const sub = parts[1] || '';
    return { ...base, kind: 'settings', active: 'settings', detail: true, sub, title: sub === 'notifications' ? 'Уведомления' : 'Настройки' };
  }
  if (parts[0] === 'agents') return { ...base, kind: 'agents', active: 'agents', root: true, title: 'Агенты' };
  if (parts[0] === 'cli') return { ...base, kind: 'cli', active: '', root: true, title: 'CLI' };
  if (parts[0] === 'login') return { ...base, kind: 'login', title: 'Вход' };
  if (parts[0] === 'register') return { ...base, kind: 'register', title: 'Регистрация' };
  if (parts[0] === 'auth-error') return { ...base, kind: 'auth-error', title: 'Ошибка входа' };
  if (parts[0] === 'missing') return { ...base, kind: 'public-notfound', title: 'Страница не найдена' };
  return { ...base, kind: 'notfound', title: 'Не найдено' };
}

/* ---------- Theme / frame ---------- */
const FRAMES = { desktop: { w: 1440, h: 900 }, tablet: { w: 1024, h: 900 }, phone: { w: 390, h: 844 } };
function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.motion = state.settings.motion ? 'on' : 'off';
  const btn = document.getElementById('themeBtn');
  if (btn) {
    btn.innerHTML = `${icon(state.theme === 'dark' ? 'sun' : 'moon')}<span>${state.theme === 'dark' ? 'Тёмная' : 'Светлая'}</span>`;
    btn.setAttribute('aria-label', state.theme === 'dark' ? 'Переключить на светлую тему' : 'Переключить на тёмную тему');
    btn.setAttribute('aria-pressed', String(state.theme === 'dark'));
  }
}
function applyFrame() {
  const f = FRAMES[state.frame];
  const width = state.frameWidthOverride || f.w;
  const frame = document.getElementById('frame');
  const slot = document.getElementById('frameSlot');
  if (!frame || !slot) return;
  const noChrome = document.body.classList.contains('no-chrome');
  if (noChrome) {
    frame.style.width = width + 'px';
    frame.style.height = '100vh';
    frame.style.transform = 'none';
    frame.style.borderRadius = '0';
    frame.style.border = '0';
    frame.style.boxShadow = 'none';
    slot.style.width = width + 'px';
    slot.style.height = '100vh';
  } else {
    frame.style.width = width + 'px';
    frame.style.height = f.h + 'px';
    frame.style.transform = '';
    frame.style.borderRadius = '';
    frame.style.border = '';
    frame.style.boxShadow = '';
    const stage = document.getElementById('stage');
    const availW = Math.max(200, stage.clientWidth - 48);
    const availH = Math.max(200, stage.clientHeight - 48);
    const scale = Math.min(1, availW / width, availH / f.h);
    document.documentElement.style.setProperty('--frame-scale', scale);
    frame.style.transform = `scale(${scale})`;
    slot.style.width = (width * scale) + 'px';
    slot.style.height = (f.h * scale) + 'px';
  }
  $$('#frameSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.frame === state.frame)));
}

/* ---------- Shell ---------- */
const NAV = [
  { id: 'work', href: '#/work', label: 'Работа', icon: 'work' },
  { id: 'projects', href: '#/projects', label: 'Проекты', icon: 'projects' },
  { id: 'runners', href: '#/runners', label: 'Раннеры', icon: 'runners' },
  { id: 'memory', href: '#/memory', label: 'Память', icon: 'memory' },
  { id: 'settings', href: '#/settings', label: 'Настройки', icon: 'settings' }
];
const NAV_ADMIN = { id: 'agents', href: '#/agents', label: 'Агенты', icon: 'agents' };

function navCount(id) {
  if (id === 'work') return activeAttention().length;
  if (id === 'runners') return workspaceRunners().filter(r => r.status === 'offline').length;
  return 0;
}

function workspaceAvatar(cls = '') {
  const w = getWorkspace(state.workspace);
  return `<span class="avatar avatar--project ${cls}" aria-hidden="true">${esc(w.short)}</span>`;
}

function workspaceChip(cls = '') {
  const w = getWorkspace(state.workspace);
  return `<button class="chip chip--button workspace-chip ${cls}" type="button" data-action="open-workspace" aria-label="${esc(workspaceChipText())}" title="${esc(workspaceChipText())}" aria-haspopup="dialog" aria-expanded="${state.pop === 'workspace'}">${workspaceAvatar('avatar--sm')}<span class="workspace-chip__name">${esc(w.name)}</span><span class="workspace-chip__count">${w.projects.length} ${plural(w.projects.length, 'проект', 'проекта', 'проектов')}</span>${icon('chevronDown')}</button>`;
}

function sidebar(active) {
  const w = getWorkspace(state.workspace);
  const offline = workspaceRunners().filter(r => r.status === 'offline').length;
  const members = (state.members[w.key] || []).length;
  return `<nav class="sidebar" aria-label="Основная навигация">
    <a class="brand" href="#/work" aria-label="Intentra — на главную">${brandLockup()}</a>
    ${!state.viewer ? `<button class="btn btn--primary create-btn" type="button" data-action="focus-create" ${state.scenario === 'offline' ? 'disabled title="Ждёт сети"' : ''}>${icon('plus')}Новый интент</button>` : ''}
    <div class="sidebar__nav">
      ${NAV.map(n => `<a class="nav-item" href="${n.href}" ${active === n.id ? 'aria-current="page"' : ''}>${icon(n.icon, 'nav-item__icon')}<span class="nav-item__label">${n.label}</span>${navCount(n.id) ? `<span class="nav-item__count">${navCount(n.id) > 99 ? '99+' : navCount(n.id)}</span>` : ''}</a>`).join('')}
      ${state.role === 'admin' ? `<a class="nav-item" href="${NAV_ADMIN.href}" ${active === 'agents' ? 'aria-current="page"' : ''}>${icon(NAV_ADMIN.icon, 'nav-item__icon')}<span class="nav-item__label">${NAV_ADMIN.label}</span></a>` : ''}
    </div>
    <div class="sidebar__bottom">
      <button class="workspace-trigger sidebar__workspace" type="button" data-action="open-workspace" aria-haspopup="dialog" aria-expanded="${state.pop === 'workspace'}" aria-label="${esc(workspaceChipText())}">
        ${workspaceAvatar()}
        <span class="workspace-trigger__meta"><span class="workspace-trigger__name">Пространство: ${esc(w.name)}</span><span class="workspace-trigger__sub">${w.projects.length} ${plural(w.projects.length, 'проект', 'проекта', 'проектов')}</span></span>
        <span class="project-trigger__chev">${icon('chevronDown')}</span>
      </button>
      <div class="sidebar__foot">
        <div class="sidebar__foot-line">${dot('live', true)}<span>Живые обновления</span></div>
        <div class="sidebar__foot-line"><span>${onlineRunners().length} из ${workspaceRunners().length} онлайн${offline ? ` · ${offline} офлайн` : ''}</span></div>
        <div class="sidebar__demo">макет · демо-данные</div>
      </div>
    </div>
  </nav>`;
}

function rail(active) {
  const w = getWorkspace(state.workspace);
  return `<nav class="rail" aria-label="Основная навигация">
    <a class="rail__logo" href="#/work" aria-label="Intentra — на главную">${brandMark('rail__logo-mark')}</a>
    <span class="rail__divider" aria-hidden="true"></span>
    ${!state.viewer ? `<button class="rail__create" type="button" data-action="focus-create" aria-label="Новый интент" ${state.scenario === 'offline' ? 'disabled title="Ждёт сети"' : ''}>${icon('plus')}</button>` : ''}
    <span class="rail__divider" aria-hidden="true"></span>
    ${NAV.filter(n => n.id !== 'settings' && n.id !== 'agents').map(n => `<a class="rail__item" href="${n.href}" ${active === n.id ? 'aria-current="page"' : ''} aria-label="${n.label}${navCount(n.id) ? `, ${navCount(n.id)} требуют внимания` : ''}">${icon(n.icon)}${navCount(n.id) ? `<span class="rail__item__badge">${navCount(n.id)}</span>` : ''}<span class="rail__tip" aria-hidden="true">${n.label}</span></a>`).join('')}
    ${state.role === 'admin' ? `<a class="rail__item" href="#/agents" ${active === 'agents' ? 'aria-current="page"' : ''} aria-label="Агенты" style="width:44px;height:44px">${icon('agents')}<span class="rail__tip" aria-hidden="true">Агенты</span></a>` : ''}
    <span class="rail__spacer"></span>
    <button class="rail__item rail__project rail__workspace" type="button" data-action="open-workspace" aria-label="${esc(workspaceChipText())}" title="${esc(workspaceChipText())}" aria-haspopup="dialog" aria-expanded="${state.pop === 'workspace'}">${workspaceAvatar()}<span class="rail__tip" aria-hidden="true">${esc(w.name)}</span></button>
    <a class="rail__item rail__settings" href="#/settings" ${active === 'settings' ? 'aria-current="page"' : ''} aria-label="Настройки" style="width:44px;height:44px">${icon('settings')}<span class="rail__tip" aria-hidden="true">Настройки</span></a>
    <button class="rail__item" type="button" data-action="open-user" aria-label="Меню пользователя" style="width:44px;height:44px;margin-top:2px">${avatar('Антон Соколов', 'avatar--sm')}<span class="rail__tip" aria-hidden="true">Антон Соколов</span></button>
  </nav>`;
}

function bellButton() {
  const n = unseenAttention().length;
  const label = n ? `Уведомления, ${n} новых` : 'Уведомления';
  return `<button class="icon-btn" type="button" data-action="open-bell" aria-label="${label}" aria-haspopup="dialog" aria-expanded="${state.pop === 'bell'}" aria-controls="bellPopover">
    ${icon('bell')}${n ? `<span class="icon-btn__badge" aria-hidden="true">${n > 99 ? '99+' : n}</span>` : ''}
  </button>`;
}
function userButton(cls = 'avatar-btn') {
  return `<button class="avatar-btn ${cls}" type="button" data-action="open-user" aria-label="Открыть меню пользователя" aria-haspopup="menu" aria-expanded="${state.pop === 'user'}">${avatar('Антон Соколов')}</button>`;
}

function topbar(route) {
  const isPhone = state.frame === 'phone';
  const isDetail = route.detail;
  if (isPhone && isDetail) {
    const backTo = route.kind === 'intent' ? '#/work' : route.kind === 'project' ? '#/projects' : route.kind === 'settings' ? '#/settings' : '#/work';
    return `<header class="topbar" role="banner">
      <a class="icon-btn" href="${backTo}" aria-label="Назад">${icon('arrowLeft')}</a>
      ${workspaceChip('workspace-chip--compact')}
      <span class="topbar__spacer"></span>
      ${bellButton()}
      ${userButton('avatar-btn')}
    </header>`;
  }
  return `<header class="topbar" role="banner">
    ${isPhone ? `<a class="topbar__brand" href="#/work" aria-label="Intentra — на главную">${brandMark('topbar__mark')}</a>` : ''}
    ${isPhone ? workspaceChip('workspace-chip--phone') : ''}
    <button class="search-trigger" type="button" data-action="open-palette" aria-label="Поиск или команда" aria-haspopup="dialog" aria-controls="commandPalette">
      ${icon('search')}<span class="search-trigger__label">Поиск или команда</span><span class="kbd" aria-hidden="true">⌘K</span>
    </button>
    <span class="topbar__spacer"></span>
    <div class="topbar__tools">${bellButton()}${userButton()}</div>
  </header>`;
}

function bottomBar(active) {
  const slots = [
    { id: 'work', href: '#/work', label: 'Работа', icon: 'work' },
    { id: 'projects', href: '#/projects', label: 'Проекты', icon: 'projects' },
    { id: 'runners', href: '#/runners', label: 'Раннеры', icon: 'runners' },
    { id: 'memory', href: '#/memory', label: 'Память', icon: 'memory' }
  ];
  return `<nav class="bottom-bar" aria-label="Основная навигация">
    ${slots.map(s => {
      const count = navCount(s.id);
      const name = s.label + (count ? `, ${count} требуют внимания` : '');
      return `<a class="bottom-bar__slot" href="${s.href}" aria-label="${name}" ${active === s.id ? 'aria-current="page"' : ''}>${icon(s.icon)}<span>${s.label}</span>${count ? `<span class="bottom-bar__badge" aria-hidden="true">${count}</span>` : ''}</a>`;
    }).join('')}
    <button class="bottom-bar__slot bottom-bar__slot--more" type="button" data-action="open-more" aria-label="Ещё${active === 'more' ? ', текущий раздел' : ''}" aria-haspopup="dialog">
      ${icon('more')}<span>Ещё</span>${active === 'more' ? '' : ''}
    </button>
  </nav>`;
}

function skipLink() { return `<a class="skip-link" href="#main">К содержимому</a>`; }

function shellContent(route, params) {
  const isPhone = state.frame === 'phone';
  const showBottom = isPhone && route.root;
  const sticky = route.kind === 'intent' ? stickyAction(route) : '';
  return `${skipLink()}
  <div class="shell">
    ${sidebar(route.active)}
    ${rail(route.active)}
    <div class="workspace">
      ${topbar(route)}
      <main class="main" id="main" tabindex="-1">${surfaceNotice(route)}${surfaceStateContent(route, params)}</main>
      ${sticky}
      ${showBottom ? bottomBar(route.active) : ''}
      ${route.kind === 'intent' && state.panel ? panelHTML(route) : ''}
    </div>
  </div>
  ${overlaysHTML(route)}`;
}

/* ---------- Work screen ---------- */
function createScopeLabel() {
  if (state.createScope === 'auto') return 'Ассистент определит';
  if (state.createScope === 'all') {
    const n = workspaceProjects().length;
    return `Все проекты (${n})`;
  }
  return getProject(state.createScope).name;
}
function createScopeAvatar() {
  if (state.createScope === 'auto') return `<span class="avatar avatar--mint" aria-hidden="true">${icon('agents')}</span>`;
  if (state.createScope === 'all') return workspaceAvatar('avatar--sm');
  return projectAvatar(state.createScope, 'avatar--sm');
}
function workScopeCount() { return workspaceProjects().length; }

function renderWork() {
  const scenario = state.scenario;
  const w = getWorkspace(state.workspace);
  const offline = scenario === 'offline';
  const error = scenario === 'error';
  const empty = scenario === 'empty';
  const q = empty ? 0 : openQuestionCount();
  const free = freeSlotCount();
  const online = onlineRunners().length;
  const attention = activeAttention();
  const compact = state.frame !== 'desktop';
  const statusText = empty
    ? 'Пока тихо · новых решений нет'
    : state.frame === 'phone'
      ? `${q} ${plural(q, 'ответ', 'ответа', 'ответов')} · ${free} ${plural(free, 'слот', 'слота', 'слотов')} · ${online} ${plural(online, 'раннер', 'раннера', 'раннеров')}`
      : `${q ? `${q} ${plural(q, 'ответ ждёт', 'ответа ждут', 'ответов ждут')}` : 'Ответов не ждём'} · ${free} ${plural(free, 'слот свободен', 'слота свободно', 'слотов свободно')} · ${online} ${plural(online, 'раннер онлайн', 'раннера онлайн', 'раннеров онлайн')}`;

  const composer = `<form class="composer composer--create" data-form="create" aria-label="Новый интент">
    <label class="composer__label" for="createText">Что нужно сделать?</label>
    <textarea class="composer__input" id="createText" rows="1" placeholder="Опишите намерение одной фразой" data-create-text ${offline || state.viewer ? 'disabled' : ''}>${esc(state.createText)}</textarea>
    <div class="composer__context">${dot(offline ? 'idle' : 'live')}<span>Пространство «${esc(w.name)}» · задачи распределятся по проектам</span></div>
    ${state.createError ? `<div class="field__error" role="alert">${esc(state.createError)}</div>` : ''}
    <div class="composer__meta">
      <button class="chip chip--button composer__scope" type="button" data-action="open-scope" aria-haspopup="dialog" aria-expanded="${state.pop === 'scope'}" aria-label="Проекты интента: ${esc(createScopeLabel())}">${createScopeAvatar()}<span>${esc(createScopeLabel())}</span>${icon('chevronDown')}</button>
      ${priorityControlCreate()}
      ${offline ? `<span class="caption composer__offline">Создание подождёт сети — черновик сохранён.</span>` : ''}
      <button class="btn btn--primary composer__submit" type="submit" data-action="create-intent" ${offline || state.viewer ? 'disabled' : ''}>${icon('arrowRight')}Создать</button>
    </div>
    ${state.viewer ? `<div class="caption" style="margin-top:8px">Вы наблюдатель: создание недоступно.</div>` : ''}
  </form>`;

  let mainContent = '';
  if (error) {
    mainContent = `<div class="card" style="padding:0">
      <div class="empty">
        <span class="empty__mark">${icon('alert')}</span>
        <div class="empty__title">Не получилось загрузить работу</div>
        <p class="empty__text">Данные не потеряны. Показать очередь и список снова?</p>
        <div class="empty__actions"><button class="btn btn--primary" type="button" data-action="retry-load">${icon('refresh')}Повторить</button></div>
      </div>
    </div>`;
  } else if (empty) {
    mainContent = `<div class="work-list"><div class="empty">
      <span class="empty__mark">${icon('work')}</span>
      <div class="empty__title">Пока тихо</div>
      <p class="empty__text">Новых решений нет. Сформулируйте первый интент — это одна фраза.</p>
      <div class="empty__actions"><button class="btn btn--primary" type="button" data-action="focus-create">${icon('plus')}Сформулировать интент</button></div>
    </div></div>`;
  } else {
    mainContent = `${workFilters()}
    <div class="work-list" id="workList">
      ${workspaceIntents().map(intentRow).join('')}
      <div class="no-results" id="noResults" hidden>Ничего не нашлось. Попробуйте название или статус.</div>
    </div>`;
  }

  return `<div class="page page--work">
    <header class="work-head">
      <div class="work-head__context">
        <h1 tabindex="-1">Работа</h1>
        <span class="workspace-header-chip workspace-context-label">${workspaceAvatar('avatar--sm')}<span>${esc(workspaceChipText())}</span></span>
        <div class="work-head__status">${dot(q ? 'wait' : 'live', !q)}<span>${esc(statusText)}</span><span class="work-head__filter-line"><span class="list-row__sep" aria-hidden="true"></span>Проект: <button class="btn--link" type="button" data-action="open-project-filter" aria-haspopup="dialog">${esc(projectFilterText())}</button></span></div>
      </div>
      <div class="work-head__actions">
        <button class="icon-btn" type="button" data-action="refresh-work" aria-label="Обновить работу">${icon('refresh')}</button>
      </div>
    </header>
    ${offline ? `<div class="banner banner--warning" role="status" style="margin-bottom:16px">
      ${icon('info', 'banner__icon')}
      <div class="banner__body"><div class="banner__title">Нет связи</div><div class="banner__text">Показаны последние загруженные данные. Ответы и создание ждут сети — черновики сохранены.</div></div>
      <button class="btn btn--secondary btn--sm banner__action" type="button" data-action="retry-load">Обновить</button>
    </div>` : ''}
    ${composer}
    <div class="work-grid ${compact ? 'work-grid--compact' : ''}">
      ${compact ? `<aside class="work-rail" aria-label="Требует внимания">${attentionPanel(attention, true)}</aside>` : ''}
      <div class="work-main">${mainContent}
        ${empty ? '' : `<div class="work-footnote"><span>${workspaceIntents().length} ${plural(workspaceIntents().length, 'интент', 'интента', 'интентов')} в пространстве</span><span class="work-footnote__sep" aria-hidden="true"></span><span>${attention.length} ${plural(attention.length, 'решение', 'решения', 'решений')} ждёт вас</span><span class="work-footnote__sep" aria-hidden="true"></span><a class="health__link" href="#/notifications">Журнал</a></div>`}
      </div>
      ${compact
        ? `<div class="work-extra">${queueStrip()}${healthCard()}</div>`
        : `<aside class="work-rail" aria-label="Требует внимания и очередь">${attentionPanel(attention, false)}${queueStrip()}${healthCard()}</aside>`}
    </div>
  </div>`;
}

function workFilters() {
  const c = counts();
  const opts = [['all', 'Все'], ['needs', 'Ждёт меня'], ['working', 'В работе'], ['queued', 'В очереди'], ['done', 'Завершённые']];
  return `<div class="filters">
    <div class="segmented" role="group" aria-label="Фильтр интентов">
      ${opts.map(([id, label]) => `<button type="button" data-action="set-filter" data-filter="${id}" aria-pressed="${state.workFilter === id}">${label}<span class="segmented__count">${c[id]}</span></button>`).join('')}
    </div>
    <div class="filters__search">${icon('search')}<input class="input" id="workSearch" type="search" placeholder="Найти интент" aria-label="Найти интент" value="${esc(state.workSearch)}"></div>
    <button class="chip chip--button filter-chip" type="button" data-action="open-project-filter" aria-haspopup="dialog" aria-expanded="${state.pop === 'project-filter'}"><span class="filter-chip__label">Проект</span><span>${esc(projectFilterText())}</span>${icon('chevronDown')}</button>
    <span class="filters__count" id="filterCount">${workspaceIntents().length} ${plural(workspaceIntents().length, 'интент', 'интента', 'интентов')}</span>
  </div>`;
}

function attentionPanel(attention, compact) {
  if (!attention.length) {
    return `<div class="attention-summary attention-summary--quiet"><div class="attention-summary__head"><span class="label">Требует вас</span><span class="badge-count">0</span></div><div class="caption">Новых решений нет. Можно посмотреть очередь ниже.</div></div>`;
  }
  const first = attention[0];
  const more = attention.length - 1;
  if (compact && state.frame === 'phone' && !state.attentionOpen) {
    const firstAction = first.kind === 'missing-runner'
      ? `<button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(first.projectKey)}">Подключить</button>`
      : `<a class="btn btn--secondary btn--sm" href="${attentionHref(first)}" ${state.scenario === 'offline' && first.kind === 'questions' ? 'aria-disabled="true" tabindex="-1"' : ''}>${attentionAction(first)}</a>`;
    return `<section class="attention-line" aria-label="Требует внимания">
      <span class="attention-line__count">${attention.length}</span>
      <div class="attention-line__body"><span class="attention-line__label">Требует вас</span><span class="attention-line__title">${esc(first.title)}</span></div>
      ${firstAction}
      <button class="btn btn--ghost btn--sm attention-line__all" type="button" data-action="toggle-attention" aria-label="Показать все решения" aria-expanded="false">Все</button>
    </section>`;
  }
  if (compact && !state.attentionOpen) {
    return `<section class="attention-summary" aria-label="Требует внимания">
      <div class="attention-summary__head"><span class="label">Требует вас</span><span class="badge-count" aria-label="${attention.length} требуют внимания">${attention.length}</span><button class="btn btn--ghost btn--sm" type="button" data-action="toggle-attention" aria-expanded="false">Показать все</button></div>
      <div class="attention-summary__row">
        ${dot(first.tone, first.kind === 'questions')}
        <div class="grow"><div class="attention-summary__title">${esc(first.title)}</div><div class="attention-summary__meta">${esc(first.meta || '')}</div></div>
        ${first.kind === 'missing-runner'
          ? `<button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(first.projectKey)}">Подключить</button>`
          : `<a class="btn btn--secondary btn--sm" href="${attentionHref(first)}" ${state.scenario === 'offline' && first.kind === 'questions' ? 'aria-disabled="true" tabindex="-1"' : ''}>${attentionAction(first)}</a>`}
      </div>
      ${more ? `<div class="attention-summary__more">Ещё ${more}: ${attention.slice(1).map(i => i.label.toLowerCase()).join(', ')}</div>` : ''}
    </section>`;
  }
  return `<div class="attention-full">
    <div class="work-rail__head"><h2>Требует вас</h2><span class="badge-count" aria-label="${attention.length} требуют внимания">${attention.length}</span>${compact ? `<button class="btn btn--ghost btn--sm" type="button" data-action="toggle-attention" aria-expanded="true">Свернуть</button>` : ''}</div>
    <div class="attention-grid">${attention.map(needsCard).join('')}</div>
  </div>`;
}

function needsCard(item) {
  const it = item.intent;
  const canAct = !state.viewer && !(state.scenario === 'offline' && item.kind === 'questions');
  const action = item.kind === 'missing-runner'
    ? `<button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(item.projectKey)}" ${state.scenario === 'offline' ? 'disabled title="Ждёт сети"' : ''}>Подключить</button>`
    : `<a class="btn btn--secondary btn--sm" href="${attentionHref(item)}" ${state.scenario === 'offline' ? 'aria-disabled="true" tabindex="-1"' : ''}>${attentionAction(item)}</a>`;
  return `<article class="needs-card needs-card--${item.tone}">
    <div class="needs-card__kind">${icon(item.icon)}<span>${esc(item.label)}</span></div>
    <div class="needs-card__title">${esc(item.title)}</div>
    <div class="needs-card__meta">${esc(item.meta || '')}</div>
    <div class="needs-card__foot">
      ${canAct ? action : `<span class="caption">${state.scenario === 'offline' ? 'Ждёт сети' : 'Только просмотр'}</span>`}
      <span class="needs-card__age">${item.intent ? priorityIcon(item.intent.priority, 'priority-icon--inline') : ''}${esc(item.age)}</span>
    </div>
  </article>`;
}

function intentRow(it) {
  const projects = intentProjects(it);
  const confirmed = scopeIsConfirmed(it);
  const m = statusMeta(it);
  const scopeNames = confirmed ? projects.map(k => getProject(k).name).join(' ') : 'ассистент определит';
  const search = [it.title, it.author, scopeNames, getWorkspace(it.workspace).name, m.label, stageName(it), it.code].join(' ').toLowerCase();
  const offline = state.scenario === 'offline';
  const inline = !state.viewer ? (
    it.status === 'failed' ? `<button class="btn btn--secondary btn--sm" type="button" data-action="retry" data-intent="${esc(it.id)}" ${offline ? 'disabled title="Ждёт сети"' : ''}>Повторить</button>` :
    it.status === 'working' ? `<button class="icon-btn" type="button" data-action="pause" data-intent="${esc(it.id)}" aria-label="Пауза: ${esc(it.title)}" title="Пауза">${icon('pause')}</button>` :
    it.status === 'paused' ? `<button class="icon-btn" type="button" data-action="resume" data-intent="${esc(it.id)}" aria-label="Продолжить: ${esc(it.title)}" title="Продолжить">${icon('play')}</button>` :
    it.status === 'acceptance' ? `<a class="btn btn--secondary btn--sm" href="#/intents/${esc(it.id)}?panel=acceptance" ${offline ? 'aria-disabled="true" tabindex="-1"' : ''}>Открыть</a>` : ''
  ) : '';
  return `<div class="intent-row" data-intent-row data-bucket="${bucketOf(it)}" data-projects="${esc(confirmed ? projects.join(' ') : '')}" data-search="${esc(search)}">
    <div class="intent-row__state">${statusDot(it)}<span>${esc(rowStatusLabel(it))}</span></div>
    <div class="intent-row__main">
      <div class="intent-row__title"><a href="#/intents/${esc(it.id)}" title="${esc(it.title)}">${esc(it.title)}</a><span class="intent-row__author">${esc(it.author)}</span></div>
      <div class="intent-row__meta">
        <span class="intent-row__scope">${scopeChips(it, 3)}</span>
        <span class="list-row__sep" aria-hidden="true"></span>
        <span>${esc(stageName(it))}</span>
        ${it.status === 'queued' && it.queue ? `<span class="list-row__sep" aria-hidden="true"></span><span>очередь · ${esc(it.queue.wait)}</span>` : ''}
      </div>
    </div>
    <div class="intent-row__end">
      ${priorityHit(it)}
      <span class="intent-row__time" title="Время в текущем состоянии">${esc(it.statusAge)}</span>
      ${inline}
    </div>
  </div>`;
}

function queueStrip() {
  const online = onlineRunners();
  const total = online.reduce((n, r) => n + r.slots, 0);
  const busy = online.reduce((n, r) => n + r.busy, 0);
  const reserved = online.reduce((n, r) => n + r.reserved, 0);
  const free = Math.max(0, total - busy - reserved);
  const queue = QUEUE.filter(x => x.workspace === state.workspace && x.lane === 'batch');
  const projects = [...new Set(queue.map(q => getProject(q.project).name))];
  return `<section class="queue-strip" aria-label="Очередь и слоты">
    <div class="queue-strip__top"><span class="queue-strip__num">${queue.length}</span><span class="queue-strip__label">в очереди · ${free} из ${total} слотов свободно</span></div>
    <div class="queue-strip__bar" aria-hidden="true">
      <span style="width:${total ? busy / total * 100 : 0}%;background:var(--info)"></span>
      <span style="width:${total ? reserved / total * 100 : 0}%;background:var(--accent-strong)"></span>
      <span style="width:${total ? free / total * 100 : 0}%;background:var(--surface-muted)"></span>
    </div>
    <div class="queue-strip__legend"><span><i style="background:var(--info)"></i>сборки</span><span><i style="background:var(--accent-strong)"></i>ответы и запуск</span><span><i style="background:var(--surface-muted);border:1px solid var(--border-strong)"></i>свободно</span></div>
    ${projects.length ? `<div class="caption">Проекты в очереди: ${esc(projects.join(', '))}.</div>` : ''}
    <div class="caption">Ответы и запуск идут вне очереди.</div>
    <a class="queue-strip__link" href="#/runners">Раннеры и очередь →</a>
  </section>`;
}

function healthCard() {
  return `<section class="health" aria-label="Последние результаты и здоровье системы">
    <div class="health__row">${dot('success')}<span>Принят · Тёмная тема в PWA</span><time>09:18</time></div>
    <div class="health__row">${dot('live')}<span>Проверки · 24 из 24 за сутки</span><time>сейчас</time></div>
    <div class="health__row">${dot('idle')}<span>${onlineRunners().length} из ${workspaceRunners().length} раннеров онлайн</span><time>3 с</time></div>
    <div class="health__row"><a class="health__link" href="#/notifications">Журнал →</a></div>
  </section>`;
}

function applyWorkFilterDom() {
  const list = document.getElementById('workList');
  if (!list) return;
  const q = state.workSearch.trim().toLowerCase();
  let shown = 0;
  $$('[data-intent-row]', list).forEach(row => {
    const matchQ = !q || row.dataset.search.includes(q);
    const matchF = state.workFilter === 'all' || row.dataset.bucket === state.workFilter;
    const matchP = state.projectFilter === 'all' || (row.dataset.projects || '').split(' ').includes(state.projectFilter);
    row.hidden = !(matchQ && matchF && matchP);
    if (!row.hidden) shown += 1;
  });
  const empty = document.getElementById('noResults');
  if (empty) empty.hidden = shown > 0;
  const count = document.getElementById('filterCount');
  if (count) count.textContent = `${shown} ${plural(shown, 'интент', 'интента', 'интентов')}`;
}

/* ---------- Intent screen ---------- */
function primaryAction(it) {
  if (state.viewer) return null;
  switch (it.status) {
    case 'draft': return { label: 'Начать работу', icon: 'play', action: 'start' };
    case 'waiting': return { label: 'Ответить', icon: 'message', action: 'focus-questions' };
    case 'working': return { label: 'Пауза', icon: 'pause', action: 'pause' };
    case 'queued': return { label: 'Пауза', icon: 'pause', action: 'pause' };
    case 'paused': return { label: 'Продолжить', icon: 'play', action: 'resume' };
    case 'failed': return { label: 'Повторить', icon: 'refresh', action: 'retry' };
    case 'acceptance': return { label: 'Принять', icon: 'check', action: 'open-accept' };
    default: return null;
  }
}
function primaryButton(it, cls = '') {
  const a = primaryAction(it);
  if (!a) return '';
  return `<button class="btn btn--primary ${cls}" type="button" data-action="${a.action}" data-intent="${esc(it.id)}">${icon(a.icon)}${esc(a.label)}</button>`;
}
function stickyAction(route) {
  const it = getIntent(route.intentId);
  if (!it) return '';
  if (it.status === 'waiting' && !state.viewer) {
    return `<div class="sticky-action"><button class="btn btn--primary js-answer-submit" type="submit" form="answerForm" disabled>Ответить все</button><button class="btn btn--secondary" type="button" data-action="open-details" data-intent="${esc(it.id)}">Детали</button></div>`;
  }
  return `<div class="sticky-action">${primaryButton(it)}<button class="btn btn--secondary" type="button" data-action="open-details" data-intent="${esc(it.id)}">Детали</button></div>`;
}

function intentActions(it) {
  if (state.viewer) return `<span class="viewer-note">${icon('eye')}Наблюдатель: можно смотреть, но не менять</span>`;
  const parts = [];
  const a = primaryAction(it);
  if (a) parts.push(`<button class="btn btn--primary" type="button" data-action="${a.action}" data-intent="${esc(it.id)}">${icon(a.icon)}${esc(a.label)}</button>`);
  if (it.status === 'failed') parts.push(`<a class="btn btn--secondary" href="#/intents/${esc(it.id)}?panel=checks">Проверки</a>`);
  if (it.status === 'acceptance') parts.push(`<a class="btn btn--secondary" href="#/intents/${esc(it.id)}?panel=acceptance">Что принимаю</a>`);
  if (['waiting', 'working', 'paused', 'queued', 'acceptance', 'failed', 'draft'].includes(it.status)) {
    parts.push(`<button class="icon-btn" type="button" data-action="open-overflow" aria-label="Действия с интентом" aria-haspopup="menu" aria-expanded="${state.pop === 'overflow'}">${icon('more')}</button>`);
  }
  return parts.join('');
}

function renderIntent(route) {
  const it = getIntent(route.intentId);
  if (!it) return notFoundScreen();
  const workspace = getWorkspace(it.workspace);
  const scope = intentProjects(it);
  const banner = it.status === 'waiting' ? `<div class="attention-banner" role="status">
      ${icon('message')}
      <div class="attention-banner__text"><strong>${it.questions.length} ${plural(it.questions.length, 'вопрос', 'вопроса', 'вопросов')} ${plural(it.questions.length, 'ждёт', 'ждут', 'ждут')} ответа.</strong> Все вопросы ниже — ответьте на всё одной отправкой.</div>
      <button class="btn btn--secondary btn--sm" type="button" data-action="focus-questions">К вопросам</button>
    </div>` : '';
  const participants = ['Марина Ким', 'Антон Соколов', 'Илья Ветров'];
  return `<div class="page page--intent${it.status === 'waiting' ? ' is-waiting' : ''}">
    <header class="intent-head">
      <nav class="crumbs" aria-label="Хлебные крошки">
        <a href="#/work">Работа</a><span class="crumbs__sep" aria-hidden="true">/</span>
        <a href="#/work?workspace=${esc(it.workspace)}">${esc(workspace.name)}</a><span class="crumbs__sep" aria-hidden="true">/</span>
        <span class="mono" aria-current="page">${esc(it.code)}</span>
      </nav>
      <div class="intent-title-row">
        <div class="intent-title-block">
          <h1 tabindex="-1">${esc(it.title)}</h1>
          <div class="intent-meta">
            <span class="intent-meta__group">${statusLine(it)}<span class="list-row__sep" aria-hidden="true"></span><span>${esc(stageName(it))}</span></span>
            <span class="intent-meta__group"><span>${esc(it.author)} · ${esc(it.created)}</span></span>
            <span class="intent-meta__group participants">${participants.map(n => avatar(n, 'avatar--sm')).join('')}<span class="caption">+2</span></span>
          </div>
          <div class="intent-scope"><span class="intent-scope__label">Проекты</span>${scopeIsConfirmed(it) ? scopeChips(it, 9) : `<span class="scope-pending">${icon('agents')}определит ассистент</span>`}</div>
          <div class="intent-priority">${priorityControl(it)}${it.status === 'failed' ? `<span class="tag tag--danger">попытка ${esc(it.failure ? it.failure.attempt : '2 из 3')}</span>` : ''}</div>
        </div>
        <div class="intent-actions">${intentActions(it)}</div>
      </div>
    </header>
    <div class="intent-shell">
      <div class="intent-main">
        ${banner}
        <div class="timeline">${timelineHTML(it, route)}</div>
      </div>
      <aside class="intent-aside" aria-label="Сейчас">${nowCard(it)}<div class="now-aside-footer">Живые обновления <span class="mono">SSE</span>. Если связь пропадёт, статусы помечаются «могли устареть», данные остаются.</div></aside>
    </div>
  </div>`;
}

function timelineHTML(it, route) {
  const parts = [statementCard(it)];
  if (it.status === 'waiting') parts.push(questionCard(it));
  if (it.decisions) parts.push(answersSummary(it));
  if (it.messages && it.messages.length) {
    parts.push(it.status === 'draft' ? conversationCard(it) : conversationCollapsed(it));
  }
  if (scopeIsConfirmed(it) && it.plan.length) parts.push(planCard(it));
  if (scopeIsConfirmed(it) && ['working', 'queued', 'failed', 'paused', 'acceptance', 'accepted'].includes(it.status)) parts.push(executionCard(it));
  if (scopeIsConfirmed(it) && it.checks.length && it.status !== 'queued') parts.push(checksCard(it));
  if (scopeIsConfirmed(it) && ['acceptance', 'accepted'].includes(it.status)) parts.push(acceptanceCard(it));
  parts.push(composerCard(it));
  return parts.join('');
}

function statementCard(it) {
  const workspace = getWorkspace(it.workspace);
  return `<article class="tl-card tl-card--statement">
    <div class="card__eyebrow"><span class="label">Намерение</span><span class="tag">${esc(it.code)}</span>${it.status === 'draft' ? '<span class="tag tag--memory">обсуждение</span>' : ''}</div>
    <p class="tl-statement">${esc(it.statement)}</p>
    <div class="tl-statement__meta">
      ${avatar(it.author, 'avatar--sm')}<span>${esc(it.author)}</span><span class="list-row__sep" aria-hidden="true"></span>
      ${priorityIcon(it.priority, 'priority-icon--inline')}<span class="list-row__sep" aria-hidden="true"></span>
      <span class="workspace-inline">${esc(workspace.name)}</span><span class="list-row__sep" aria-hidden="true"></span>
      <span>${esc(intentProjects(it).length)} ${plural(intentProjects(it).length, 'проект', 'проекта', 'проектов')}</span><span class="list-row__sep" aria-hidden="true"></span>
      <span>создан ${esc(it.created)}</span>
      ${it.status === 'draft' ? `<span class="list-row__sep" aria-hidden="true"></span><span class="faint">работа ещё не начата</span>` : ''}
    </div>
  </article>`;
}

function messagesHTML(it) {
  return it.messages.map(m => `<div class="message ${m.who === 'user' ? 'message--user' : ''}">
    <span class="message__avatar">${m.who === 'user' ? avatar(m.role || 'Антон Соколов', 'avatar--sm') : `<span class="avatar avatar--sm avatar--mint" aria-hidden="true">А</span>`}</span>
    <div class="message__body">
      <div class="message__head"><span class="message__who">${esc(m.role)}</span><span class="message__when">${esc(m.when)}</span></div>
      <div class="message__text">${esc(m.text)}</div>
    </div>
  </div>`).join('');
}
function conversationCard(it) {
  return `<article class="tl-card">
    <div class="tl-head"><div class="tl-head__avatar"><span class="avatar avatar--sm avatar--mint" aria-hidden="true">А</span></div>
      <div class="tl-head__body"><div class="tl-head__who">Обсуждение <span class="tl-head__when">${it.messages.length} ${plural(it.messages.length, 'сообщение', 'сообщения', 'сообщений')}</span></div><div class="tl-head__meta">Ассистент на связи · отвечает в контексте интента</div></div>
      <div class="tl-head__end"><span class="status status--live">${dot('live')}<span class="status__text">на связи</span></span></div>
    </div>
    ${messagesHTML(it)}
  </article>`;
}
function conversationCollapsed(it) {
  const last = it.messages[it.messages.length - 1];
  return `<details class="tl-card tl-card--quiet">
    <summary class="tl-collapsed">${icon('message')}<span class="tl-collapsed__title">Обсуждение</span><span>${it.messages.length} ${plural(it.messages.length, 'сообщение', 'сообщения', 'сообщений')}</span><span class="tl-collapsed__count">последнее ${esc(last.when)}</span>${icon('chevronDown')}</summary>
    <div style="margin-top:12px">${messagesHTML(it)}</div>
  </details>`;
}

function questionCard(it) {
  const total = it.questions.length;
  const title = total === 1
    ? 'Нужен ответ на 1 вопрос'
    : `Нужны ответы на ${total} ${plural(total, 'вопрос', 'вопроса', 'вопросов')}`;
  const draft = state.answers[it.id] || {};
  const complete = answerComplete(it, draft);
  const answeredValid = it.questions.filter(q => draft[q.id] && (draft[q.id] !== 'own' || ((state.answerTexts[it.id] || {})[q.id] || '').trim())).length;
  const disabled = state.viewer || !complete ? 'disabled' : '';
  return `<section class="tl-card qcard" id="questions" tabindex="-1" aria-labelledby="qTitle">
    <div class="card__eyebrow"><span class="tag tag--warning">Нужен ответ</span><span class="caption">${total} ${plural(total, 'вопрос', 'вопроса', 'вопросов')} · все сразу</span></div>
    <h2 class="card__title" id="qTitle">${title}</h2>
    <div class="qcard__top">
      <span class="qcard__progress js-answer-progress">Отвечено <strong>${answeredValid}</strong> из ${total}</span>
      <button class="btn btn--primary btn--sm js-answer-submit" type="submit" form="answerForm" id="answerSubmitTop" ${disabled}>Ответить все</button>
    </div>
    <p class="qcard__intro">Ответьте на всё сразу. Каждый ответ станет решением проекта; рекомендация отмечена, но не выбрана за вас.</p>
    <form id="answerForm" data-form="answers" data-intent="${esc(it.id)}">
      <div class="qcard__questions">
        ${it.questions.map((q, idx) => questionField(it, q, idx)).join('')}
      </div>
      <div class="qcard__foot">
        <button class="btn btn--primary js-answer-submit" type="submit" id="answerSubmit" ${disabled}>Ответить все</button>
        <span class="qcard__progress js-answer-progress" id="answerProgress">Отвечено <strong>${answeredValid}</strong> из ${total}</span>
        <a class="btn btn--ghost btn--sm" href="#/work">Позже</a>
        <span class="qcard__foot-note">«Решите сами» запишет допущение в память проекта. Ответы сохраняются при переходе между экранами.</span>
      </div>
    </form>
  </section>`;
}
function questionField(it, q, idx) {
  const draft = state.answers[it.id] || {};
  return `<fieldset class="q" id="q-${esc(q.id)}" data-question="${esc(q.id)}">
    <legend class="q__legend"><span class="q__num">${idx + 1}</span><span>${esc(q.title)}</span></legend>
    <p class="q__why">${esc(q.why)}</p>
    <div class="q__options" role="radiogroup" aria-labelledby="q-${esc(q.id)}-label">
      <span id="q-${esc(q.id)}-label" class="sr-only">${esc(q.title)}</span>
      ${q.options.map((o, oi) => `<label class="option">
        <input type="radio" name="${esc(it.id)}-${esc(q.id)}" value="${esc(o.value)}" data-q="${esc(q.id)}" data-intent="${esc(it.id)}" ${draft[q.id] === o.value ? 'checked' : ''} ${state.viewer ? 'disabled' : ''}>
        <span class="option__radio" aria-hidden="true"></span>
        <span class="option__body"><span class="option__title">${esc(o.label)}${o.rec ? '<span class="tag tag--accent option__rec">Рекомендация</span>' : ''}</span><span class="option__desc">${esc(o.desc)}</span></span>
      </label>`).join('')}
      <div class="option option--own">
        <label class="option__choice">
          <input type="radio" name="${esc(it.id)}-${esc(q.id)}" value="own" data-q="${esc(q.id)}" data-intent="${esc(it.id)}" ${draft[q.id] === 'own' ? 'checked' : ''} ${state.viewer ? 'disabled' : ''}>
          <span class="option__radio" aria-hidden="true"></span>
          <span class="option__title">Свой вариант</span>
        </label>
        <input class="input option__input" type="text" placeholder="Сформулируйте ответ" aria-label="Свой вариант: ${esc(q.title)}" data-answer-text data-intent="${esc(it.id)}" data-q="${esc(q.id)}" value="${esc(((state.answerTexts[it.id] || {})[q.id]) || '')}" ${state.viewer || draft[q.id] !== 'own' ? 'disabled' : ''}>
      </div>
      <label class="option option--unsure">
        <input type="radio" name="${esc(it.id)}-${esc(q.id)}" value="unsure" data-q="${esc(q.id)}" data-intent="${esc(it.id)}" ${draft[q.id] === 'unsure' ? 'checked' : ''} ${state.viewer ? 'disabled' : ''}>
        <span class="option__radio" aria-hidden="true"></span>
        <span class="option__body"><span class="option__title">Не знаю, решите сами</span><span class="option__desc">Запишем допущение и продолжим.</span></span>
      </label>
    </div>
  </fieldset>`;
}

function answersSummary(it) {
  const decisions = it.decisions || [];
  return `<article class="tl-card">
    <div class="answers-summary">
      <span class="answers-summary__icon">${icon('check')}</span>
      <div class="answers-summary__body">
        <div class="answers-summary__title">Ответы отправлены · исполнение продолжается</div>
        <div class="answers-summary__list">${decisions.map(d => `<div><strong>${esc(d.q)}</strong> — ${esc(d.a)}</div>`).join('')}</div>
      </div>
      <span class="answers-summary__when">${esc(it.answeredAt || 'только что')}</span>
    </div>
  </article>`;
}

function scopeGroups(it, items = []) {
  return intentProjects(it).map(key => ({
    key,
    project: getProject(key),
    items: items.filter(item => item.project === key)
  })).filter(g => g.items.length);
}
function missingRunnerProjects(it) {
  return intentProjects(it).filter(key => !projectHasRunner(key)).map(getProject);
}
function runnerNeededBlock(it) {
  const missing = missingRunnerProjects(it);
  if (!missing.length) return '';
  return missing.map(p => `<div class="runner-needed">${icon('server')}<span>Нужен раннер проекта <strong>${esc(p.name)}</strong></span><button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">Подключить</button></div>`).join('');
}
function projectGroupHead(g, extra = '') {
  const done = g.items.filter(t => t.state === 'done' || t.status === 'passed').length;
  return `<div class="project-group__head">${projectAvatar(g.key, 'avatar--sm')}<span class="project-group__name">${esc(g.project.name)}</span><span class="project-group__count">${done} из ${g.items.length}${extra ? ' · ' + extra : ''}</span></div>`;
}

function planCard(it) {
  const plan = it.plan.filter(t => intentProjects(it).includes(t.project));
  const groups = scopeGroups(it, plan);
  const done = plan.filter(t => t.state === 'done').length;
  return `<article class="tl-card artifact-card">
    <div class="artifact-card__head">
      <span class="artifact-card__icon">${icon('layers')}</span>
      <div class="grow"><div class="artifact-card__title">План</div><div class="artifact-card__meta">${groups.length} ${plural(groups.length, 'проект', 'проекта', 'проектов')} · ${plan.length} ${plural(plan.length, 'задача', 'задачи', 'задач')} · ${done} ${plural(done, 'готова', 'готовы', 'готовы')} · ${it.acceptance.length} ${plural(it.acceptance.length, 'критерий', 'критерия', 'критериев')} приёмки</div></div>
      <a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=plan" aria-label="Открыть план">Открыть ${icon('chevronRight')}</a>
    </div>
    <div class="plan-groups">
      ${groups.map(g => `<div class="plan-group">
        ${projectGroupHead(g, !projectHasRunner(g.key) ? 'нужен раннер' : '')}
        <div class="plan-preview">
          ${g.items.slice(0, 2).map(t => `<div class="plan-preview__row"><span class="plan-preview__id">${esc(t.id)}</span><span class="plan-preview__title">${esc(t.title)}</span><span class="plan-preview__status">${taskStatus(t.state)}</span></div>`).join('')}
        </div>
        ${g.items.length > 2 ? `<div class="plan-group__more">ещё ${g.items.length - 2} ${plural(g.items.length - 2, 'задача', 'задачи', 'задач')}</div>` : ''}
      </div>`).join('')}
    </div>
    <div class="caption">Статусы двигает система. Задачи распределены по проектам, перетаскивать карточки не нужно.</div>
  </article>`;
}
function taskStatus(s) {
  if (s === 'done') return statusWord('success', 'Готово');
  if (s === 'active') return `<span class="status status--live">${dot('live', true)}<span class="status__text">В работе</span></span>`;
  return statusWord('idle', 'Ждёт');
}

function executionCard(it) {
  const plan = it.plan.filter(t => intentProjects(it).includes(t.project));
  const groups = scopeGroups(it, plan);
  const projectSummary = groups.length ? `<div class="execution-projects">${groups.map(g => {
    const done = g.items.filter(t => t.state === 'done').length;
    return `<div class="execution-project ${it.activeProject === g.key ? 'is-active' : ''}">${projectAvatar(g.key, 'avatar--sm')}<span class="execution-project__name">${esc(g.project.name)}</span><span class="execution-project__meta">${done}/${g.items.length} ${plural(g.items.length, 'задача', 'задачи', 'задач')}</span>${projectHasRunner(g.key) ? dot('live') : `<span class="tag tag--warning">нужен раннер</span>`}</div>`;
  }).join('')}</div>` : '';
  if (it.status === 'queued') {
    const q = it.queue || { pos: 2, wait: '≈ 8–15 мин', reason: 'Две задачи впереди' };
    return `<article class="tl-card artifact-card">
      <div class="artifact-card__head"><span class="artifact-card__icon">${icon('clock')}</span><div class="grow"><div class="artifact-card__title">Очередь</div><div class="artifact-card__meta">${scopeChips(it, 3)} · ждёт свободный слот сборки</div></div><span class="tag tag--warning">позиция ${q.pos}</span></div>
      ${projectSummary}
      ${runnerNeededBlock(it)}
      <div class="now-queue"><strong>${esc(q.wait)}</strong> · ${esc(q.reason)}. Ответы и запуск идут вне очереди — эта работа слоту не мешает.</div>
      <div class="artifact-card__foot"><a class="btn btn--secondary btn--sm" href="#/runners">Раннеры и очередь ${icon('arrowRight')}</a><span class="caption">Честная позиция, без выдуманного ETA.</span></div>
    </article>`;
  }
  if (it.status === 'failed') {
    const f = it.failure || { gate: 'lint', attempt: '2 из 3', text: 'Проверка не прошла.', file: '—' };
    return `<article class="tl-card artifact-card">
      <div class="artifact-card__head"><span class="artifact-card__icon" style="color:var(--danger)">${icon('alert')}</span><div class="grow"><div class="artifact-card__title">Проверка не прошла</div><div class="artifact-card__meta">${esc(f.gate)} · попытка ${esc(f.attempt)} · ${scopeChips(it, 1)}</div></div><a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=checks">Проверки ${icon('chevronRight')}</a></div>
      ${projectSummary}
      <div class="failure-box">
        <div class="failure-box__title">${icon('alert')}${esc(f.gate)} остановил проверку</div>
        <div class="failure-box__body">${esc(f.text)}<br><code>${esc(f.file)}</code></div>
      </div>
      <div class="artifact-card__foot">
        <button class="btn btn--primary btn--sm" type="button" data-action="retry" data-intent="${esc(it.id)}">${icon('refresh')}Повторить</button>
        <a class="btn btn--secondary btn--sm" href="#/intents/${esc(it.id)}?panel=execution&task=t2">Открыть задачу</a>
        <span class="caption">Повтор начнётся с последнего шага, не с нуля.</span>
      </div>
    </article>`;
  }
  const p = it.status === 'waiting' ? 46 : it.status === 'paused' ? it.progress : it.status === 'acceptance' || it.status === 'accepted' ? 100 : it.progress;
  const paused = ['waiting', 'paused'].includes(it.status);
  const title = it.status === 'paused' ? 'Пауза' : it.status === 'waiting' ? 'Исполнение на паузе' : it.status === 'acceptance' || it.status === 'accepted' ? 'Исполнение завершено' : 'Исполнение';
  const meta = it.status === 'waiting' ? 'Работа ждёт ответа на вопросы' : it.status === 'paused' ? 'Работа остановлена вручную' : it.status === 'acceptance' || it.status === 'accepted' ? 'Все задачи и проверки завершены' : `${stageName(it)} · ${it.activeProject ? esc(getProject(it.activeProject).name) + ' · ' : ''}задача ${it.activeTask + 1} из ${plan.length}`;
  return `<article class="tl-card artifact-card">
    <div class="artifact-card__head"><span class="artifact-card__icon">${icon('play')}</span><div class="grow"><div class="artifact-card__title">${title}</div><div class="artifact-card__meta">${meta}</div></div><a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=execution">Детали ${icon('chevronRight')}</a></div>
    ${projectSummary}
    ${runnerNeededBlock(it)}
    <div class="progress-line">
      <div class="progress-line__top"><strong>${esc(it.job ? it.job.detail : it.what)}</strong><span class="mono">${p}%</span></div>
      <div class="progress ${paused ? 'progress--paused' : ''}" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="Прогресс исполнения"><div class="progress__fill" style="width:${p}%"></div></div>
      <div class="progress-line__top"><span>${it.job ? `${esc(it.job.name)} · ${esc(it.job.elapsed)}` : esc(it.what)}</span><span class="mono">${it.job && it.job.project ? esc(getProject(it.job.project).name) : (it.runner ? esc(it.runner) : 'раннер не занят')}</span></div>
    </div>
    ${it.status === 'working' ? `<div class="artifact-card__foot"><button class="btn btn--secondary btn--sm" type="button" data-action="pause" data-intent="${esc(it.id)}">${icon('pause')}Пауза</button><span class="caption">Можно закрыть — вернёмся с уведомлением.</span></div>` : ''}
    ${it.status === 'paused' ? `<div class="artifact-card__foot"><button class="btn btn--primary btn--sm" type="button" data-action="resume" data-intent="${esc(it.id)}">${icon('play')}Продолжить</button><span class="caption">Продолжит с задачи ${it.activeTask + 1}.</span></div>` : ''}
    ${it.status === 'waiting' ? `<div class="artifact-card__foot"><button class="btn btn--secondary btn--sm" type="button" data-action="focus-questions">${icon('message')}К вопросам</button><span class="caption">Пока ответа нет, задача не двигается.</span></div>` : ''}
  </article>`;
}

function checksCard(it) {
  const checks = it.checks.filter(c => intentProjects(it).includes(c.project));
  const passed = checks.filter(c => c.status === 'passed').length;
  const groups = scopeGroups(it, checks);
  return `<article class="tl-card artifact-card">
    <div class="artifact-card__head"><span class="artifact-card__icon">${icon('shield')}</span><div class="grow"><div class="artifact-card__title">Проверки</div><div class="artifact-card__meta">${passed} из ${checks.length} ${plural(checks.length, 'проверки', 'проверок', 'проверок')} пройдено · по проектам</div></div><a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=checks">Все проверки ${icon('chevronRight')}</a></div>
    <div class="check-groups">
      ${groups.map(g => `<div class="check-group">
        ${projectGroupHead(g)}
        <div class="artifact-list">${g.items.map(c => `<div class="artifact-list__row">${checkStatus(c)}<span>${esc(c.name)}</span><span class="mono">${esc(c.tool)}</span><span class="mono" style="margin-left:auto">${esc(c.dur)}</span></div>`).join('')}</div>
      </div>`).join('')}
    </div>
    <div class="caption">Вывод проверок остаётся на раннере. В центре — статус, код возврата и длительность.</div>
  </article>`;
}
function checkStatus(c) {
  if (c.status === 'passed') return `<span class="status status--live">${dot('success')}<span class="status__text">Пройдено</span></span>`;
  if (c.status === 'failed') return `<span class="status status--danger">${dot('danger')}<span class="status__text">Не пройдено</span></span>`;
  if (c.status === 'running') return `<span class="status status--live">${dot('live', true)}<span class="status__text">Идёт</span></span>`;
  if (c.status === 'blocked') return `<span class="status status--wait">${dot('wait')}<span class="status__text">Нет раннера</span></span>`;
  return `<span class="status status--muted">${dot('idle')}<span class="status__text">Ждёт</span></span>`;
}

function acceptanceCard(it) {
  const accepted = it.status === 'accepted';
  const acs = it.acceptance.filter(a => intentProjects(it).includes(a.project));
  const groups = scopeGroups(it, acs);
  const ready = groups.filter(g => g.items.every(a => a.status === 'passed')).length;
  return `<article class="tl-card artifact-card" id="acceptance">
    <div class="artifact-card__head"><span class="artifact-card__icon" style="color:${accepted ? 'var(--success)' : 'var(--warning)'}">${icon(accepted ? 'checkCircle' : 'check')}</span><div class="grow"><div class="artifact-card__title">${accepted ? 'Принято' : 'Приёмка'}</div><div class="artifact-card__meta">${accepted ? `Принят ${esc(it.statusAge)} назад · ${groups.length} ${plural(groups.length, 'проект', 'проекта', 'проектов')} · одна общая приёмка` : `${ready} из ${groups.length} ${plural(groups.length, 'проекта', 'проектов', 'проектов')} готовы · одна общая приёмка`}</div></div><a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=acceptance">Открыть ${icon('chevronRight')}</a></div>
    <div class="acceptance-box">
      <div class="acceptance-groups">${groups.map(g => `<div class="acceptance-group">
        ${projectGroupHead(g)}
        <div class="ac-list">${g.items.map(ac => `<div class="ac-row"><span class="ac-row__id">${esc(ac.id)}</span><span class="ac-row__text">${esc(ac.text)}</span><span class="ac-row__status">${acStatus(ac.status)}</span></div>`).join('')}</div>
      </div>`).join('')}</div>
      <div class="diff-summary"><span>${esc(it.files.length)} ${plural(it.files.length, 'файл', 'файла', 'файлов')}</span><span class="mono diff-summary__add">+${it.files.reduce((n, f) => n + (parseInt((f.stat.match(/\+(\d+)/) || [0, 0])[1], 10) || 0), 0)}</span><span class="mono diff-summary__del">−${it.files.reduce((n, f) => n + (parseInt((f.stat.match(/−(\d+)/) || [0, 0])[1], 10) || 0), 0)}</span><span class="list-row__sep" aria-hidden="true"></span><span class="mono">${esc(it.branch || '—')}</span></div>
      <div class="privacy-line">${icon('lock')}<span>Только имена, строки и проверки. Содержимое остаётся на вашей машине.</span></div>
      ${!accepted ? `<div class="artifact-card__foot">${state.viewer ? `<span class="viewer-note">${icon('eye')}Наблюдатель не может принять</span>` : `<button class="btn btn--primary" type="button" data-action="open-accept" data-intent="${esc(it.id)}">${icon('check')}Принять результат</button><span class="caption">Ветка останется, мерж — вручную.</span>`}</div>` : `<div class="caption">Эпизод записан в память проекта. Дальше — новая работа.</div>`}
    </div>
  </article>`;
}
function acStatus(s) {
  if (s === 'passed') return `<span class="status status--live">${dot('success')}<span class="status__text">Пройден</span></span>`;
  if (s === 'failed') return `<span class="status status--danger">${dot('danger')}<span class="status__text">Не пройден</span></span>`;
  return `<span class="status status--wait">${dot('wait')}<span class="status__text">Ждёт проверки</span></span>`;
}

function composerCard(it) {
  if (it.status === 'accepted' || it.status === 'cancelled') {
    return `<div class="composer composer--disabled"><div class="caption">${it.status === 'accepted' ? 'Интент принят. Обсуждение закрыто, эпизод записан в память проекта.' : 'Интент отменён. Обсуждение закрыто.'}</div></div>`;
  }
  if (state.viewer) {
    return `<div class="composer composer--disabled"><div class="caption">${icon('eye')} Вы наблюдатель: можно смотреть обсуждение, но не писать и не менять решения.</div></div>`;
  }
  const val = state.composer[it.id] || '';
  return `<form class="composer composer--intent" data-form="message" data-intent="${esc(it.id)}">
    <label class="sr-only" for="composer-${esc(it.id)}">Сообщение ассистенту</label>
    <textarea class="composer__input" id="composer-${esc(it.id)}" rows="2" placeholder="${it.status === 'draft' ? 'Обсудите рамку или начните работу…' : 'Написать ассистенту…'}" data-composer="${esc(it.id)}">${esc(val)}</textarea>
    <div class="send-row">
      <span class="send-row__hint">Enter — отправить · Shift+Enter — перенос</span>
      <button class="btn btn--primary" type="submit" data-action="send-message" data-intent="${esc(it.id)}">${icon('send')}Отправить</button>
    </div>
  </form>`;
}

function nowCard(it) {
  const workspace = getWorkspace(it.workspace);
  const confirmed = scopeIsConfirmed(it);
  const activeKey = it.activeProject || intentProjects(it)[0];
  const activeProject = getProject(activeKey);
  const runner = it.runner ? getRunner(it.runner) : null;
  const primary = primaryAction(it);
  const queue = it.queue;
  const links = [
    { id: 'spec', label: 'Спецификация', icon: 'file', enabled: !!it.specSummary },
    { id: 'plan', label: 'План', icon: 'layers', enabled: confirmed && it.plan.length > 0 },
    { id: 'execution', label: 'Исполнение', icon: 'play', enabled: confirmed && ['working', 'queued', 'failed', 'paused', 'acceptance', 'accepted'].includes(it.status) },
    { id: 'checks', label: 'Проверки', icon: 'shield', enabled: confirmed && it.checks.length > 0 },
    { id: 'acceptance', label: 'Приёмка', icon: 'checkCircle', enabled: confirmed && ['acceptance', 'accepted'].includes(it.status) }
  ];
  const nextText = it.status === 'waiting' ? 'После ответов — распределить оставшиеся задачи по проектам и передать на проверку.' : it.next;
  return `<section class="now-card">
    <div class="now-card__head"><span class="label">Сейчас</span>${['working', 'queued'].includes(it.status) ? `<span class="status status--live">${dot('live', true)}<span class="status__text">live</span></span>` : ''}<a class="icon-btn" href="#/intents/${esc(it.id)}?panel=execution" aria-label="Открыть детали исполнения">${icon('info')}</a></div>
    <div class="now-top">${statusDot(it)}<span class="now-stage">${esc(stageName(it))}</span><span class="caption">${esc(it.statusAge)} в состоянии</span></div>
    <div class="now-what">${esc(it.what)}</div>
    <div class="now-next">${icon('arrowRight')}<span>Дальше: ${esc(nextText)}</span></div>
    <div class="now-card__details">
      <div class="now-meta">
        <div class="now-meta__row"><span class="now-meta__label">Пространство</span><span class="now-meta__value">${esc(workspace.name)} · ${workspace.projects.length} ${plural(workspace.projects.length, 'проект', 'проекта', 'проектов')}</span></div>
        <div class="now-meta__row"><span class="now-meta__label">Активный проект</span><span class="now-meta__value">${confirmed ? esc(activeProject.name) : 'определит ассистент'}</span></div>
        <div class="now-meta__row"><span class="now-meta__label">Раннер</span><span class="now-meta__value">${confirmed && runner ? `${esc(runner.name)} · ${runner.status === 'building' ? 'собирает' : runner.status === 'idle' ? 'простаивает' : 'офлайн'}` : 'не занят'}</span></div>
        <div class="now-meta__row"><span class="now-meta__label">Очередь</span><span class="now-meta__value">${queue ? `позиция ${queue.pos} · ${esc(queue.wait)}` : 'не ждёт'}</span></div>
      </div>
      ${queue ? `<div class="now-queue">Ждёт свободный слот сборки. <strong>${esc(queue.wait)}</strong> · ${esc(queue.reason)}.</div>` : ''}
      ${confirmed ? runnerNeededBlock(it) : ''}
      ${['waiting', 'queued'].includes(it.status) ? `<div class="now-promise">${icon('shield')}<span>Ответы и запуск идут вне очереди: слоты под них зарезервированы на каждом раннере.</span></div>` : ''}
    </div>
    ${primary ? `<div class="now-action"><button class="btn btn--primary btn--block" type="button" data-action="${primary.action}" data-intent="${esc(it.id)}">${icon(primary.icon)}${esc(primary.label)}</button></div>` : ''}
    <div class="now-links" aria-label="Панели интента">
      ${links.map(l => l.enabled ? `<a class="now-link" href="#/intents/${esc(it.id)}?panel=${l.id}">${icon(l.icon)}<span>${l.label}</span><span class="now-link__chev">${icon('chevronRight')}</span></a>` : `<span class="now-link" aria-disabled="true" style="opacity:.5">${icon(l.icon)}<span>${l.label}</span><span class="now-link__chev caption">ещё нет</span></span>`).join('')}
    </div>
    <div class="caption" style="margin-top:10px">${esc(workspace.name)} · ${esc(it.code)}</div>
  </section>`;
}

/* ---------- Artifact panels ---------- */
function panelHTML(route) {
  const it = getIntent(route.intentId);
  if (!it) return '';
  const panel = state.panel || 'spec';
  const task = state.panelTask ? it.plan[parseInt(String(state.panelTask).replace(/\D/g, ''), 10) - 1] : null;
  const titles = { spec: 'Спецификация', plan: 'План', execution: task ? `Задача ${task.id}` : 'Исполнение', checks: 'Проверки', acceptance: 'Приёмка' };
  const title = titles[panel] || 'Детали';
  const workspace = getWorkspace(it.workspace);
  const scope = scopeIsConfirmed(it) ? intentProjects(it).map(k => getProject(k).name).join(', ') : 'проекты определит ассистент';
  const pendingScope = !scopeIsConfirmed(it) && ['plan', 'execution', 'checks', 'acceptance'].includes(panel);
  return `<div class="panel" role="region" aria-label="${esc(title)}">
    <div class="panel__scrim" data-action="close-panel"></div>
    <section class="panel__surface">
      <div class="panel__head">
        <button class="icon-btn panel__close" type="button" data-action="close-panel" aria-label="Закрыть панель">${icon('close')}</button>
        <div><div class="panel__title">${esc(title)}</div><div class="panel__meta">${esc(it.code)} · ${esc(workspace.name)} · ${esc(scope)}</div></div>
        <span class="grow"></span>
        ${panel === 'execution' && task ? `<a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=execution">К исполнению</a>` : ''}
      </div>
      <div class="panel__body">${pendingScope ? pendingScopePanel(it, title) : panelBody(it, panel, task)}</div>
    </section>
  </div>`;
}

function pendingScopePanel(it, title) {
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">${esc(title)}</h2>
    <p class="panel__lede">Состав проектов ещё не подтверждён. Ассистент предложил набор, человек подтверждает его первым вопросом. План, исполнение и проверки появятся после этого.</p>
    <div class="card card--quiet" style="padding:16px;margin-top:12px">
      <div class="caption" style="margin-bottom:8px">Предварительный набор</div>
      <div class="row" style="flex-wrap:wrap">${scopeChips(it, 9)}</div>
      <div class="runner-needed" style="margin-top:12px">${icon('message')}<span>Подтвердите состав в вопросе «Какие проекты затронуть?».</span><a class="btn btn--primary btn--sm" href="#/intents/${esc(it.id)}?q=q3">К вопросу</a></div>
    </div>`;
}

function panelBody(it, panel, task) {
  if (panel === 'spec') return specPanel(it);
  if (panel === 'plan') return planPanel(it);
  if (panel === 'execution') return task ? taskPanel(it, task) : executionPanel(it);
  if (panel === 'checks') return checksPanel(it);
  if (panel === 'acceptance') return acceptancePanel(it);
  return specPanel(it);
}

function specPanel(it) {
  const acs = it.acceptance;
  const groups = scopeGroups(it, acs);
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">Спецификация</h2>
    <p class="panel__lede">${esc(it.specSummary || 'Спецификация ещё готовится. Она появится здесь после первого этапа.')}</p>
    <div class="panel__grid2">
      <div class="panel__stat"><div class="panel__stat-label">Пространство</div><div class="panel__stat-value" style="font-size:15px">${esc(getWorkspace(it.workspace).name)} · ${intentProjects(it).length} ${plural(intentProjects(it).length, 'проект', 'проекта', 'проектов')}</div><div class="panel__stat-sub">${esc(intentProjects(it).map(k => getProject(k).name).join(', '))}</div></div>
      <div class="panel__stat"><div class="panel__stat-label">Версия sha</div><div class="panel__stat-value mono" style="font-size:15px">${esc(it.sha || '—')} <button class="btn btn--ghost btn--sm" type="button" data-action="copy" data-copy="${esc(it.sha || '')}" aria-label="Скопировать sha">${icon('copy')}</button></div><div class="panel__stat-sub">${esc(it.specVersion || '—')} · содержимое остаётся на раннере</div></div>
    </div>
    <section class="panel__section">
      <h3 class="panel__h3">Критерии приёмки <span class="caption">${acs.length}</span></h3>
      <div class="acceptance-groups">${groups.map(g => `<div class="acceptance-group">${projectGroupHead(g)}<div class="ac-list">${g.items.map(ac => `<div class="ac-row"><span class="ac-row__id">${esc(ac.id)}</span><span class="ac-row__text">${esc(ac.text)}</span><span class="ac-row__status">${acStatus(ac.status)}</span></div>`).join('')}</div></div>`).join('') || '<p class="caption">Критериев пока нет.</p>'}</div>
    </section>
    <section class="panel__section">
      <h3 class="panel__h3">Что должно быть готово</h3>
      <div class="check-list">${(it.dod || []).map(d => `<div class="check-row">${icon('checkCircle')}<span class="check-row__name">${esc(d)}</span></div>`).join('') || '<p class="caption">Определение готовности появится вместе со спецификацией.</p>'}</div>
    </section>
    <section class="panel__section">
      <h3 class="panel__h3">Детали</h3>
      <dl>
        <div class="panel__row"><dt>Интент</dt><dd class="mono">${esc(it.code)}</dd></div>
        <div class="panel__row"><dt>Пространство</dt><dd>${esc(getWorkspace(it.workspace).name)}</dd></div>
        <div class="panel__row"><dt>Проекты</dt><dd>${esc(intentProjects(it).map(k => getProject(k).name).join(', '))}</dd></div>
        <div class="panel__row"><dt>Создан</dt><dd>${esc(it.created)}</dd></div>
        <div class="panel__row"><dt>Автор</dt><dd>${esc(it.author)}</dd></div>
      </dl>
    </section>`;
}

function planPanel(it) {
  const plan = it.plan.filter(t => intentProjects(it).includes(t.project));
  const groups = scopeGroups(it, plan);
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">План</h2>
    <p class="panel__lede">${plan.length} ${plural(plan.length, 'задача', 'задачи', 'задач')} в ${groups.length} ${plural(groups.length, 'проекте', 'проектах', 'проектах')}. Ассистент распределил задачи по проектам; человек не дублирует задачу на проект.</p>
    <div class="plan-panel-groups">
      ${groups.map(g => `<section class="plan-panel-group">
        ${projectGroupHead(g)}
        <div class="task-list">
          ${g.items.map(t => `<div class="task-row">
            <span class="task-row__id">${esc(t.id)}</span>
            <div class="task-row__body"><div class="task-row__title">${esc(t.title)}</div>
              <div class="task-row__meta">${t.ac.map(a => `<span class="tag">${esc(a)}</span>`).join('')}<span>раннер: ${esc(t.runner || '—')}</span><span>${t.id !== g.items[0].id ? `после ${esc(g.items[Math.max(0, g.items.indexOf(t) - 1)].id)}` : 'первая в проекте'}</span></div>
            </div>
            <div class="task-row__end">${taskStatus(t.state)}<a class="btn btn--ghost btn--sm" href="#/intents/${esc(it.id)}?panel=execution&task=${esc(String(it.plan.indexOf(t) + 1))}">Открыть</a></div>
          </div>`).join('')}
        </div>
      </section>`).join('')}
    </div>
    <section class="panel__section"><div class="privacy-line">${icon('lock')}<span>План не перетаскивается: статусы меняет система. Изменение порядка — новый план, а не ручная правка.</span></div></section>`;
}

function taskPanel(it, task) {
  const idx = it.plan.indexOf(task) + 1;
  const steps = [
    { title: 'Прочитать спецификацию и критерии', state: 'done' },
    { title: task.state === 'done' ? 'Написать и проверить код' : 'Написать код и тесты', state: task.state === 'done' ? 'done' : task.state === 'active' ? 'active' : 'queued' },
    { title: 'Прогнать проверки', state: task.state === 'done' ? 'done' : 'queued' }
  ];
  const taskProject = getProject(task.project);
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">${esc(task.id)} · ${esc(task.title)}</h2>
    <p class="panel__lede">${projectChip(task.project)} · ${taskStatus(task.state)} · критерии ${task.ac.join(', ')} · раннер ${esc(task.runner || '—')}</p>
    <div class="panel__grid2">
      <div class="panel__stat"><div class="panel__stat-label">Попытка</div><div class="panel__stat-value">2</div><div class="panel__stat-sub">из 3 разрешённых</div></div>
      <div class="panel__stat"><div class="panel__stat-label">Проект и ветка</div><div class="panel__stat-value mono" style="font-size:13px;overflow-wrap:anywhere">${esc(taskProject.name)} · ${esc(it.branch || '—')}</div><div class="panel__stat-sub">код остаётся на раннере</div></div>
    </div>
    <section class="panel__section">
      <h3 class="panel__h3">Шаги</h3>
      <div class="execution-log">${steps.map((s, i) => `<div class="execution-log__row"><time>${String(i + 1).padStart(2, '0')}</time><span class="check-row__name">${esc(s.title)}</span><span style="margin-left:auto">${taskStatus(s.state)}</span></div>`).join('')}</div>
    </section>
    ${it.failure ? `<section class="panel__section"><h3 class="panel__h3">Находка</h3><div class="failure-box"><div class="failure-box__title">${icon('alert')}${esc(it.failure.gate)}</div><div class="failure-box__body">${esc(it.failure.text)}<br><code>${esc(it.failure.file)}</code></div></div><p class="caption">Вывод проверки остался на раннере: <code>intentra logs ${esc(it.code)}</code>.</p></section>` : ''}
    <section class="panel__section">
      <h3 class="panel__h3">Связанные файлы</h3>
      <div class="file-list">${it.files.filter(f => f.project === task.project).map(f => `<div class="file-row"><span class="file-row__path">${esc(f.path)}</span><span class="file-row__stat file-row__stat--${f.kind}">${esc(f.stat)}</span></div>`).join('') || '<p class="caption">Изменённых файлов пока нет.</p>'}</div>
    </section>
    <section class="panel__section"><div class="caption">Задача ${idx} из ${it.plan.length}. URL панели остаётся внутри интента — ссылку можно отправить коллеге.</div></section>`;
}

function executionPanel(it) {
  const plan = it.plan.filter(t => intentProjects(it).includes(t.project));
  const checks = it.checks.filter(c => intentProjects(it).includes(c.project));
  const groups = scopeGroups(it, plan);
  const missing = missingRunnerProjects(it);
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">Исполнение</h2>
    <p class="panel__lede">${esc(it.what)}</p>
    ${missing.length ? `<div class="runner-needed-panel">${missing.map(p => `<div class="runner-needed">${icon('server')}<span>Нужен раннер проекта <strong>${esc(p.name)}</strong></span><button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">Подключить</button></div>`).join('')}</div>` : ''}
    <div class="panel__grid2">
      <div class="panel__stat"><div class="panel__stat-label">Задачи</div><div class="panel__stat-value">${plan.filter(t => t.state === 'done').length} / ${plan.length}</div><div class="panel__stat-sub">завершено</div></div>
      <div class="panel__stat"><div class="panel__stat-label">Проверки</div><div class="panel__stat-value">${checks.filter(c => c.status === 'passed').length} / ${checks.length}</div><div class="panel__stat-sub">${checks.filter(c => c.status === 'failed').length ? 'есть падение' : 'пройдено'}</div></div>
    </div>
    <section class="panel__section">
      <h3 class="panel__h3">По проектам</h3>
      <div class="execution-panel-groups">
        ${groups.map(g => {
          const done = g.items.filter(t => t.state === 'done').length;
          const checksFor = checks.filter(c => c.project === g.key);
          return `<div class="execution-panel-group">
            <div class="project-group__head">${projectAvatar(g.key)}<span class="project-group__name">${esc(g.project.name)}</span><span class="project-group__count">${done}/${g.items.length} задач · ${checksFor.filter(c => c.status === 'passed').length}/${checksFor.length} проверок</span>${projectHasRunner(g.key) ? dot('live') : `<span class="tag tag--warning">нужен раннер</span>`}</div>
            <div class="execution-log">${g.items.map(t => `<div class="execution-log__row"><time>${esc(t.id)}</time><span>${esc(t.title)}</span><span style="margin-left:auto">${taskStatus(t.state)}</span></div>`).join('')}</div>
          </div>`;
        }).join('')}
      </div>
    </section>
    ${it.job ? `<section class="panel__section"><h3 class="panel__h3">Активная задача</h3><div class="now-queue">${esc(it.job.name)} · ${esc(it.job.detail)} · ${esc(it.job.elapsed)}</div><p class="caption" style="margin-top:8px">Проект <span class="mono">${esc(it.job.project ? getProject(it.job.project).name : '—')}</span> · раннер <span class="mono">${esc(it.runner || '—')}</span> · ветка <span class="mono">${esc(it.branch || '—')}</span></p></section>` : ''}
    ${it.failure ? `<section class="panel__section"><h3 class="panel__h3">Причина падения</h3><div class="failure-box"><div class="failure-box__title">${icon('alert')}${esc(it.failure.gate)} · попытка ${esc(it.failure.attempt)}</div><div class="failure-box__body">${esc(it.failure.text)}<br><code>${esc(it.failure.file)}</code></div></div><div class="artifact-card__foot"><button class="btn btn--primary btn--sm" type="button" data-action="retry" data-intent="${esc(it.id)}">${icon('refresh')}Повторить</button></div></section>` : ''}
    <section class="panel__section">
      <h3 class="panel__h3">События</h3>
      <div class="execution-log">${(it.events || []).map(e => `<div class="execution-log__row"><time>${esc(e.t)}</time><span>${esc(e.text)}</span></div>`).join('')}</div>
    </section>
    ${it.files.length ? `<section class="panel__section"><h3 class="panel__h3">Изменённые файлы</h3>${scopeGroups(it, it.files).map(g => `<div class="file-group"><div class="project-group__head">${projectAvatar(g.key)}<span class="project-group__name">${esc(g.project.name)}</span></div><div class="file-list">${g.items.map(f => `<div class="file-row"><span class="file-row__path">${esc(f.path)}</span><span class="file-row__stat file-row__stat--${f.kind}">${esc(f.stat)}</span></div>`).join('')}</div></div>`).join('')}<div class="privacy-line" style="margin-top:10px">${icon('lock')}<span>Только имена и строки. Содержимое остаётся на вашей машине.</span></div></section>` : ''}`;
}

function checksPanel(it) {
  const checks = it.checks.filter(c => intentProjects(it).includes(c.project));
  const groups = scopeGroups(it, checks);
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">Проверки</h2>
    <p class="panel__lede">Гейты и их результат по проектам. Полный вывод остаётся на раннере, в центре — статус, код возврата, длительность и попытка.</p>
    <div class="check-groups">
      ${groups.map(g => `<section class="check-group">
        ${projectGroupHead(g)}
        <div class="check-list">${g.items.map(c => `<div class="check-row">
          ${checkStatus(c)}
          <span class="check-row__name">${esc(c.name)}<span class="mono">${esc(c.tool)} · код ${esc(c.exit)} · ${esc(c.dur)} · попытка ${esc(c.attempt)}</span></span>
        </div>`).join('')}</div>
      </section>`).join('')}
    </div>
    <section class="panel__section">
      <h3 class="panel__h3">Вывод на раннере</h3>
      <div class="code-block">intentra logs ${esc(it.code)} --gate ${esc(checks[0] ? checks[0].name : 'lint')}</div>
      <p class="caption" style="margin-top:8px">Центр не получает содержимое логов. Команда выполняется на машине с кодом.</p>
    </section>`;
}

function acceptancePanel(it) {
  const checks = it.checks.filter(c => intentProjects(it).includes(c.project));
  const acs = it.acceptance.filter(a => intentProjects(it).includes(a.project));
  const groups = scopeGroups(it, acs);
  const passed = checks.filter(c => c.status === 'passed').length;
  const ready = groups.filter(g => g.items.every(a => a.status === 'passed')).length;
  return `<h2 class="panel__h2" id="panelTitle" tabindex="-1">Приёмка</h2>
    <p class="panel__lede">${it.status === 'accepted' ? 'Результат принят. Эпизод записан в память проекта.' : 'Одна общая приёмка: проверьте критерии по проектам, проверки и сводку изменений. Код остаётся на раннере.'}</p>
    <div class="panel__grid2">
      <div class="panel__stat"><div class="panel__stat-label">Готовы проекты</div><div class="panel__stat-value">${ready} / ${groups.length}</div><div class="panel__stat-sub">общая приёмка одна</div></div>
      <div class="panel__stat"><div class="panel__stat-label">Проверки</div><div class="panel__stat-value">${passed} / ${checks.length}</div><div class="panel__stat-sub">${checks.some(c => c.status === 'failed') ? 'есть падение' : 'без падений'}</div></div>
    </div>
    <div class="acceptance-groups">${groups.map(g => `<div class="acceptance-group">${projectGroupHead(g)}<div class="ac-list">${g.items.map(ac => `<div class="ac-row"><span class="ac-row__id">${esc(ac.id)}</span><span class="ac-row__text">${esc(ac.text)}</span><span class="ac-row__status">${acStatus(ac.status)}</span></div>`).join('')}</div></div>`).join('')}</div>
    <section class="panel__section">
      <h3 class="panel__h3">Сводка изменений по проектам</h3>
      <div class="diff-summary"><span>${it.files.length} ${plural(it.files.length, 'файл', 'файла', 'файлов')}</span><span class="mono diff-summary__add">+${it.files.reduce((n, f) => n + (parseInt((f.stat.match(/\+(\d+)/) || [0, 0])[1], 10) || 0), 0)}</span><span class="mono diff-summary__del">−${it.files.reduce((n, f) => n + (parseInt((f.stat.match(/−(\d+)/) || [0, 0])[1], 10) || 0), 0)}</span></div>
      ${scopeGroups(it, it.files).map(g => `<div class="file-group"><div class="project-group__head">${projectAvatar(g.key)}<span class="project-group__name">${esc(g.project.name)}</span></div><div class="file-list">${g.items.map(f => `<div class="file-row"><span class="file-row__path">${esc(f.path)}</span><span class="file-row__stat file-row__stat--${f.kind}">${esc(f.stat)}</span></div>`).join('')}</div></div>`).join('')}
      <div class="privacy-line" style="margin-top:10px">${icon('lock')}<span>Содержимое, патчи и логи не передаются в центр. Проверить код можно на раннере.</span></div>
    </section>
    <section class="panel__section">
      <h3 class="panel__h3">Проверки по проектам</h3>
      <div class="check-groups check-groups--compact">${groups.map(g => {
        const gc = checks.filter(c => c.project === g.key);
        return `<div class="check-group"><div class="project-group__head">${projectAvatar(g.key)}<span class="project-group__name">${esc(g.project.name)}</span><span class="project-group__count">${gc.filter(c => c.status === 'passed').length}/${gc.length}</span></div></div>`;
      }).join('')}</div>
      <div class="caption">${passed} из ${checks.length} ${plural(checks.length, 'проверки', 'проверок', 'проверок')} пройдено. ${checks.some(c => c.status === 'failed') ? 'Есть падение — приёмка недоступна.' : 'Блокирующих падений нет.'}</div>
    </section>
    <section class="panel__section">
      <div class="banner banner--warning" role="status">${icon('info', 'banner__icon')}<div class="banner__body"><div class="banner__title">Что изменится после приёма</div><div class="banner__text">Эпизод запишется в память проекта, а ветка <span class="mono">${esc(it.branch || '—')}</span> останется на раннере. Мерж — отдельным действием.</div></div></div>
      ${it.status === 'accepted' ? `<div class="answers-summary" style="margin-top:16px"><span class="answers-summary__icon">${icon('check')}</span><div class="answers-summary__body"><div class="answers-summary__title">Принято</div><div class="caption">${esc(it.statusAge)} назад · результат записан в память</div></div></div>` : `<div class="artifact-card__foot" style="margin-top:16px">${state.viewer ? `<span class="viewer-note">${icon('eye')}Наблюдатель не может принять</span>` : `<button class="btn btn--primary" type="button" data-action="open-accept" data-intent="${esc(it.id)}">${icon('check')}Принять результат</button>`}</div>`}
    </section>`;
}

/* __INTENT_END__ */


function surfaceTitle(route) {
  const map = {
    work: 'Работа', intent: 'Интент', projects: 'Проекты', 'project-new': 'Новый проект', project: 'Проект', runners: 'Раннеры',
    memory: 'Память', notifications: 'Журнал', settings: 'Настройки', agents: 'Агенты', workspace: 'Пространство', cli: 'CLI'
  };
  return map[route.kind] || 'Раздел';
}
function surfaceNotice(route) {
  const st = state.surfaceState;
  if (!st || !['offline', 'stale', 'success', 'readonly'].includes(st)) return '';
  const copy = {
    offline: ['Нет связи', 'Показаны последние данные. Создание и ответы ждут сети; черновики сохранены.', 'warning', 'info'],
    stale: ['Данные могли устареть', 'Последнее обновление было больше 5 минут назад. Проверьте соединение с раннером.', 'info', 'clock'],
    success: ['Готово', 'Изменения сохранены. Следующий шаг уже доступен.', 'success', 'checkCircle'],
    readonly: ['Только просмотр', 'Действия недоступны для роли наблюдателя. Данные остаются доступными.', 'info', 'eye']
  }[st];
  return `<div class="surface-notice surface-notice--${copy[2]}" role="status">${icon(copy[3], 'surface-notice__icon')}<div><div class="surface-notice__title">${copy[0]}</div><div class="surface-notice__text">${copy[1]}</div></div>${st === 'offline' ? `<button class="btn btn--secondary btn--sm" type="button" data-action="retry-load">Повторить</button>` : ''}</div>`;
}
function surfaceStateContent(route, params) {
  if (state.surfaceState === 'loading') return loadingScreen(route);
  if (state.surfaceState === 'error') return surfaceErrorScreen(route);
  if (state.surfaceState === 'empty' && !['work', 'intent'].includes(route.kind)) return surfaceEmptyScreen(route);
  return screen(route, params);
}
function loadingScreen(route) {
  return `<div class="page"><header class="page-head"><div class="page-head__text"><div class="page-head__eyebrow">Загрузка · ${esc(surfaceTitle(route))}</div><div class="skeleton skeleton--title"></div><div class="skeleton skeleton--sub"></div></div></header><div class="skeleton-grid">${[1,2,3,4,5].map(i => `<div class="skeleton-card"><div class="skeleton skeleton--line"></div><div class="skeleton skeleton--line skeleton--short"></div><div class="skeleton skeleton--line skeleton--tiny"></div></div>`).join('')}</div></div>`;
}
function surfaceErrorScreen(route) {
  return `<div class="page"><header class="page-head"><div class="page-head__text"><div class="page-head__eyebrow">${esc(surfaceTitle(route))}</div><h1 tabindex="-1">Не удалось загрузить</h1><p class="page-head__sub">Данные не потеряны. Повторите запрос или вернитесь к работе.</p></div></header><div class="card"><div class="empty"><span class="empty__mark">${icon('alert')}</span><div class="empty__title">Связь с центром прервалась</div><p class="empty__text">Экран ${esc(surfaceTitle(route).toLowerCase())} не получил ответ. Попробуйте ещё раз.</p><div class="empty__actions"><button class="btn btn--primary" type="button" data-action="retry-load">${icon('refresh')}Повторить</button><a class="btn btn--secondary" href="#/work">К работе</a></div><div class="caption" style="margin-top:14px">Код ошибки: <span class="mono">SYNC-502</span></div></div></div></div>`;
}
function surfaceEmptyScreen(route) {
  const map = {
    projects: ['Проектов пока нет', 'Создайте первый репозиторий и привяжите раннер.', 'open-project-create', 'Создать проект'],
    runners: ['Раннеров пока нет', 'Подключите машину, чтобы принимать задачи.', 'open-connect', 'Подключить раннер'],
    memory: ['Память пока пуста', 'Решения и правила появятся после первого интента.', 'focus-create', 'Создать интент'],
    notifications: ['Журнал пуст', 'Решённые и прочитанные уведомления появятся здесь.', 'focus-create', 'К работе'],
    agents: ['Агентов пока нет', 'Создайте агента и опишите его навыки.', 'open-agent-new', 'Создать агента'],
    workspace: ['Пространство пустое', 'Добавьте проект и пригласите участников.', 'open-project-create', 'Создать проект']
  };
  const item = map[route.kind] || ['Пока пусто', 'Здесь появятся данные, когда они будут готовы.', 'retry-load', 'Обновить'];
  return `<div class="page"><header class="page-head"><div class="page-head__text"><div class="page-head__eyebrow">${esc(surfaceTitle(route))} · пусто</div><h1 tabindex="-1">${esc(item[0])}</h1><p class="page-head__sub">${esc(item[1])}</p></div></header><div class="card"><div class="empty"><span class="empty__mark">${icon('inbox')}</span><div class="empty__actions"><button class="btn btn--primary" type="button" data-action="${item[2]}">${icon('plus')}${esc(item[3])}</button></div></div></div></div>`;
}

/* ---------- Screen dispatcher ---------- */
function screen(route, params) {
  switch (route.kind) {
    case 'work': return renderWork();
    case 'intent': return renderIntent(route);
    case 'projects': return renderProjects();
    case 'workspace': return renderWorkspace();
    case 'project': return renderProject(route);
    case 'project-new': return renderProjectCreate();
    case 'runners': return renderRunners();
    case 'memory': return renderMemory();
    case 'notifications': return renderJournal();
    case 'settings': return route.sub === 'notifications' ? renderNotificationSettings() : renderSettings();
    case 'agents': return renderAgents();
    case 'cli': return renderCLI();
    default: return notFoundScreen();
  }
}

function notFoundScreen() {
  return `<div class="page"><div class="empty">
    <span class="empty__mark">${icon('search')}</span>
    <div class="empty__title">Здесь ничего нет</div>
    <p class="empty__text">Возможно, ссылка устарела. Работа и интенты — по адресу «Работа».</p>
    <div class="empty__actions"><a class="btn btn--primary" href="#/work">К работе</a></div>
  </div></div>`;
}

/* ---------- Access ---------- */
function nonmemberScreen() {
  const w = getWorkspace(state.workspace);
  return `<div class="public public--access">
    <header class="public__header public__wrap"><a class="brand" href="#/">${brandLockup()}</a><div class="public__actions"><a class="btn btn--ghost" href="#/login">Другой аккаунт</a><a class="btn btn--primary" href="#/">На главную</a></div></header>
    <main class="access-card public__wrap" aria-labelledby="accessTitle">
      <span class="empty__mark">${icon('lock')}</span>
      <div class="page-head__eyebrow">Доступ · ${esc(w.name)}</div>
      <h1 id="accessTitle" tabindex="-1">Нет доступа к пространству</h1>
      <p class="page-head__sub">Вы не участник пространства «${esc(w.name)}». Запросите доступ у владельца или войдите под другой учётной записью.</p>
      <div class="access-card__actions"><button class="btn btn--primary" type="button" data-action="request-access">${icon('users')}Запросить доступ</button><a class="btn btn--secondary" href="#/login">Сменить аккаунт</a></div>
      <div class="caption" style="margin-top:16px">В демо роль переключается в меню «Демо».</div>
    </main>
  </div>`;
}

/* ---------- Public: landing and login ---------- */
function landingScreen() {
  return `<div class="public">
    <header class="public__header">
      <a class="brand" href="#/" aria-label="Intentra — на главную">${brandLockup()}</a>
      <nav class="public__nav" aria-label="О продукте">
        <a href="#how">Как это работает</a><a href="#privacy">Приватность</a><a href="#/cli">CLI</a>
      </nav>
      <div class="public__actions">
        <a class="btn btn--ghost" href="#/login">Войти</a>
        <a class="btn btn--primary" href="#/login">Начать</a>
      </div>
    </header>
    <main class="public__wrap">
      <section class="hero">
        <div>
          <span class="hero__eyebrow">${dot('live', true)}Живая система для команд, которые доверяют агентам</span>
          <h1>Скажите, что нужно. Получите проверенный код.</h1>
          <p class="hero__lead">Вы формулируете намерение в пространстве. Ассистент сам определяет проекты, команда агентов работает на вашей машине и заканчивает проверенным результатом.</p>
          <div class="hero__cta">
            <a class="btn btn--primary btn--lg" href="#/login">Войти через Pocket ID ${icon('arrowRight')}</a>
            <a class="btn btn--secondary btn--lg" href="#/work">Посмотреть макет</a>
          </div>
          <div class="hero__meta">
            <span>${icon('shield')}Код остаётся на вашей машине</span>
            <span>${icon('key')}Без паролей</span>
            <span>${icon('globe')}RU / EN</span>
          </div>
        </div>
        <aside class="hero__demo" aria-label="Пример цикла работы">
          <div class="demo-head">${dot('wait')}<span class="demo-head__title">Выгрузка интентов в Markdown</span><span class="mono">INT-142</span></div>
          <div class="demo-body">
            <div class="demo-q">
              <div class="demo-q__label">Нужен ответ · 1 из 3</div>
              <div class="demo-q__title">Куда сохранять экспорт Markdown?</div>
              <div class="demo-opt demo-opt--sel"><span class="demo-opt__radio"></span><span class="grow">В папку проекта</span><span class="tag tag--accent">Рекомендация</span></div>
              <div class="demo-opt"><span class="demo-opt__radio"></span><span class="grow">Скачивать файлом</span></div>
            </div>
            <div class="demo-progress">
              <div class="demo-progress__top">${dot('live', true)}<span class="grow">Исполнение · задача 2 из 4</span><span class="mono">46%</span></div>
              <div class="demo-progress__bar"><span></span></div>
            </div>
            <div class="demo-accept">${icon('checkCircle')}<span class="grow">Проверки пройдены · можно принимать</span><span class="btn btn--secondary">Принять</span></div>
          </div>
        </aside>
      </section>

      <section class="public-section" id="how">
        <div class="public-section__head"><h2>Один объект, четыре действия</h2><p class="public-section__lead">Интент живёт на одном экране: обсуждение, вопросы, подтверждение состава проектов, план, исполнение и приёмка. Уведомление — указатель на решение, а не второй инбокс.</p></div>
        <div class="steps">
          <div class="step"><div class="step__num">01</div><div class="step__title">Сформулируйте намерение</div><div class="step__text">Одна фраза. Ассистент уточнит рамку и соберёт критерии приёмки.</div></div>
          <div class="step"><div class="step__num">02</div><div class="step__title">Ответьте на решения</div><div class="step__text">Все вопросы — в одной карточке. Рекомендация отмечена, решение остаётся за вами.</div></div>
          <div class="step"><div class="step__num">03</div><div class="step__title">Следите за работой</div><div class="step__text">Честный этап, задача и очередь. Ответы и запуск идут вне очереди сборок.</div></div>
          <div class="step"><div class="step__num">04</div><div class="step__title">Примите результат</div><div class="step__text">Критерии, проверки и сводка изменений. Код остаётся на вашей машине.</div></div>
        </div>
      </section>

      <section class="public-section" id="privacy">
        <div class="public-section__head"><h2>Приватность видна в точке сомнения</h2><p class="public-section__lead">Центр не получает код, диффы, логи и ключи. Раннер отдаёт статусы, находки и сводку без содержимого. Это правило стоит рядом с приёмкой и изменёнными файлами, а не только на лендинге.</p></div>
        <div class="guarantees">
          <div class="guarantee"><div class="guarantee__title">${icon('shield')}Код не уезжает</div><div class="guarantee__text">Работа идёт на вашем раннере. В центре — имена файлов, строки и результаты проверок.</div></div>
          <div class="guarantee"><div class="guarantee__title">${icon('key')}Вход без паролей</div><div class="guarantee__text">Pocket ID подтверждает вход на устройстве. Паролей и регистрации в продукте нет.</div></div>
          <div class="guarantee"><div class="guarantee__title">${icon('eye')}Честные состояния</div><div class="guarantee__text">Очередь, пауза и ожидание названы словами. Неизвестность — значение, а не бесконечный спиннер.</div></div>
        </div>
      </section>

      <section class="public-section">
        <div class="guarantees" style="grid-template-columns:1fr;align-items:center;padding:24px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--surface)">
          <div><div class="guarantee__title" style="font-size:18px">${icon('play')}Попробуйте цикл в макете</div><div class="guarantee__text" style="max-width:62ch">Откройте «Работу», ответьте на два вопроса одной отправкой и посмотрите, как снимается уведомление и продолжается этап. Макет открывается офлайн.</div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn--primary" href="#/work">Открыть работу</a><a class="btn btn--secondary" href="#/login">Экран входа</a></div>
        </div>
      </section>
    </main>
    <footer class="public__footer public__wrap">${brandLockup('brand__lockup--footer')}<span>Демонстрационный макет. Данные вымышлены.</span><nav><a href="#/work">Работа</a><a href="#/cli">CLI</a><a href="#/memory">Память</a></nav></footer>
  </div>`;
}

function loginScreen() {
  return `<header class="public__header">
    <a class="brand" href="#/" aria-label="Intentra — на главную">${brandLockup()}</a>
    <div class="public__actions"><a class="btn btn--ghost" href="#/">На главную</a></div>
  </header>
  <main class="login-wrap">
    <div class="login-card">
      ${brandMark('login__mark')}
      <h1>Вход в Intentra</h1>
      <p class="login-card__lead">Пароля нет. Pocket ID подтвердит вход на вашем устройстве, а Intentra вернёт вас туда, откуда вы пришли.</p>
      <div class="login-card__actions">
        <button class="btn btn--primary btn--lg btn--block" type="button" data-action="demo-login">${icon('login' in ICONS ? 'login' : 'arrowRight')}Перейти в Pocket ID</button>
        <a class="btn btn--ghost btn--block" href="#/work">Открыть демо без входа</a>
        <a class="btn btn--ghost btn--block" href="#/register">Создать пространство</a>
      </div>
      <div class="login-card__note">В демо-макете вход сразу открывает «Работу». В продукте после входа вернётесь на исходный адрес.</div>
    </div>
  </main>`;
}

/* ---------- Projects ---------- */
function projectStats(key) {
  const p = getProject(key);
  const intents = state.intents.filter(i => i.workspace === p.workspace && intentProjects(i).includes(key));
  return {
    intents: intents.length,
    members: (state.members[p.workspace] || []).length,
    runners: state.runnerData.filter(r => r.project === key).length,
    active: intents.filter(i => !['accepted', 'cancelled'].includes(i.status)).length
  };
}
function renderProjects() {
  const w = getWorkspace(state.workspace);
  const owner = canManageWorkspace();
  const all = workspaceProjects();
  const q = state.projectsQuery.trim().toLowerCase();
  const shown = all.filter(p => {
    const st = projectStats(p.key);
    const runner = state.runnerData.find(r => r.project === p.key);
    const matchQ = !q || [p.name, p.key, p.repo, p.description].join(' ').toLowerCase().includes(q);
    const matchF = state.projectsFilter === 'all' || (state.projectsFilter === 'attention' && (!runner || runner.status === 'offline')) || (state.projectsFilter === 'healthy' && runner && runner.status !== 'offline');
    return matchQ && matchF;
  });
  return `<div class="page page--projects">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">Пространство: ${esc(w.name)} · ${all.length} ${plural(all.length, 'проект', 'проекта', 'проектов')} · ${esc(roleLabel())}</div><h1 tabindex="-1">Проекты</h1><p class="page-head__sub">Репозитории пространства. Один проект наследует доступ и привязывает свой раннер.</p></div>
      <div class="page-head__actions">${owner ? `<button class="btn btn--primary" type="button" data-action="open-project-create">${icon('plus')}Создать проект</button>` : ''}</div>
    </header>
    <div class="filters project-filters">
      <div class="segmented" role="group" aria-label="Фильтр проектов">
        ${[['all','Все'],['attention','Нужен раннер'],['healthy','С раннером']].map(([id,label]) => `<button type="button" data-action="set-projects-filter" data-filter="${id}" aria-pressed="${state.projectsFilter === id}">${label}<span class="segmented__count">${id === 'all' ? all.length : all.filter(p => { const r = state.runnerData.find(x => x.project === p.key); return id === 'attention' ? (!r || r.status === 'offline') : (r && r.status !== 'offline'); }).length}</span></button>`).join('')}
      </div>
      <div class="filters__search">${icon('search')}<input class="input" id="projectsSearch" type="search" placeholder="Найти проект или репозиторий" aria-label="Найти проект" value="${esc(state.projectsQuery)}" data-projects-search></div>
      <span class="filters__count">${shown.length} из ${all.length}</span>
    </div>
    <div class="project-list">
      ${shown.map(p => {
        const st = projectStats(p.key);
        const runner = state.runnerData.find(r => r.project === p.key);
        const stateText = !runner ? 'Нужен раннер' : runner.status === 'offline' ? 'Раннер офлайн' : runner.status === 'building' ? 'Идёт сборка' : 'Готов';
        const tone = !runner ? 'warning' : runner.status === 'offline' ? 'danger' : runner.status === 'building' ? 'live' : 'success';
        return `<a class="project-row" href="#/projects/${p.key}">
          ${projectAvatar(p.key, 'avatar--lg')}
          <div class="project-row__body">
            <div class="project-row__name">${esc(p.name)}<span class="project-key">${esc(p.key)}</span><span class="project-health">${dot(tone)}${esc(stateText)}</span></div>
            <div class="project-row__meta"><span class="mono">${esc(p.repo)}</span><span class="list-row__sep" aria-hidden="true"></span><span>${esc(p.branch)}</span><span class="list-row__sep" aria-hidden="true"></span><span>${st.active} в работе</span><span class="list-row__sep" aria-hidden="true"></span><span>${esc(p.updated)}</span></div>
          </div>
          <div class="project-row__end"><span class="chip">${esc(roleLabel())}</span><span class="list-row__chev">${icon('chevronRight')}</span></div>
        </a>`;
      }).join('') || `<div class="empty empty--compact"><span class="empty__mark">${icon('projects')}</span><div class="empty__title">${all.length ? 'Ничего не нашлось' : 'Проектов пока нет'}</div><p class="empty__text">${all.length ? 'Измените запрос или фильтр.' : 'Создайте первый репозиторий и привяжите раннер.'}</p>${owner && !all.length ? `<button class="btn btn--primary btn--sm" type="button" data-action="open-project-create">${icon('plus')}Создать проект</button>` : ''}</div>`}
    </div>
    <p class="caption" style="margin-top:16px">Доступ и участники живут на уровне пространства. Проект не дублирует состав команды.</p>
  </div>`;
}

function renderProjectCreate() {
  const w = getWorkspace(state.workspace);
  const owner = canManageWorkspace();
  if (!owner) {
    return `<div class="page page--narrow"><nav class="crumbs"><a href="#/projects">Проекты</a><span class="crumbs__sep" aria-hidden="true">/</span><span aria-current="page">Новый проект</span></nav><header class="page-head"><div class="page-head__text"><div class="page-head__eyebrow">Пространство: ${esc(w.name)}</div><h1 tabindex="-1">Новый проект</h1><p class="page-head__sub">Создать проект может владелец пространства.</p></div></header><div class="banner banner--warning">${icon('lock', 'banner__icon')}<div class="banner__body"><div class="banner__title">Недостаточно прав</div><div class="banner__text">Вы ${esc(roleLabel())}. Попросите владельца создать проект или изменить вашу роль.</div></div><a class="btn btn--secondary btn--sm banner__action" href="#/projects">К проектам</a></div></div>`;
  }
  return `<div class="page page--narrow">
    <nav class="crumbs"><a href="#/projects">Проекты</a><span class="crumbs__sep" aria-hidden="true">/</span><span aria-current="page">Новый проект</span></nav>
    <header class="page-head"><div class="page-head__text"><div class="page-head__eyebrow">Пространство: ${esc(w.name)} · ${w.projects.length} ${plural(w.projects.length, 'проект', 'проекта', 'проектов')}</div><h1 tabindex="-1">Новый проект</h1><p class="page-head__sub">Репозиторий, ветка и раннер. Проект наследует участников пространства.</p></div><div class="page-head__actions"><a class="btn btn--secondary" href="#/projects">Отмена</a></div></header>
    <form class="card card--quiet settings-form project-create" data-form="project-new">
      <div class="field"><label class="field__label" for="projectName">Название</label><input class="input" id="projectName" name="name" required placeholder="Например, billing"></div>
      <div class="field"><label class="field__label" for="projectKey">Ключ</label><input class="input mono" id="projectKey" name="key" required placeholder="billing"><span class="field__help">Латиница, цифры и дефис. Ключ не меняется.</span></div>
      <div class="field field--wide"><label class="field__label" for="projectRepo">Репозиторий</label><input class="input mono" id="projectRepo" name="repo" required placeholder="intentra/billing"></div>
      <div class="field"><label class="field__label" for="projectBranch">Ветка по умолчанию</label><input class="input mono" id="projectBranch" name="branch" value="main"></div>
      <div class="field"><label class="field__label" for="projectRunnerPolicy">Раннер</label><div class="segmented" role="group" aria-label="Раннер проекта"><button type="button" data-action="set-project-runner-policy" data-value="auto" aria-pressed="${state.projectRunnerPolicy !== 'manual'}">Подключить позже</button><button type="button" data-action="set-project-runner-policy" data-value="manual" aria-pressed="${state.projectRunnerPolicy === 'manual'}">Раннер уже есть</button></div></div>
      <div class="field field--wide"><label class="field__label" for="projectDescription">Описание</label><textarea class="input" id="projectDescription" name="description" rows="2" placeholder="Что делает проект"></textarea></div>
      ${state.createError ? `<div class="field__error field--wide" role="alert">${esc(state.createError)}</div>` : ''}
      <div class="project-create__foot field--wide"><span class="caption">Проект появится в пространстве «${esc(w.name)}».</span><button class="btn btn--primary" type="submit">${icon('plus')}Создать проект</button></div>
    </form>
  </div>`;
}

function renderProject(route) {
  if (!PROJECTS.some(p => p.key === route.projectKey)) return notFoundScreen();
  const p = getProject(route.projectKey);
  const w = getWorkspace(p.workspace);
  const s = projectStats(p.key);
  const section = route.section || 'overview';
  const nav = [['overview', 'Обзор'], ['members', 'Доступ'], ['settings', 'Настройки'], ['runners', 'Раннеры']];
  let body = '';
  if (section === 'members') body = projectMembers(p);
  else if (section === 'settings') body = projectSettings(p);
  else if (section === 'runners') body = projectRunners(p);
  else body = projectOverview(p);
  return `<div class="page">
    <nav class="crumbs" aria-label="Хлебные крошки">
      <a href="#/work?workspace=${esc(w.key)}">${esc(w.name)}</a><span class="crumbs__sep" aria-hidden="true">/</span>
      <a href="#/projects">Проекты</a><span class="crumbs__sep" aria-hidden="true">/</span>
      <span class="mono" aria-current="page">${esc(p.key)}</span>
    </nav>
    <header class="project-head">
      ${projectAvatar(p.key, 'avatar--lg')}
      <div class="grow"><div class="page-head__eyebrow"><span class="project-key">${esc(p.key)}</span><span>${s.intents} ${plural(s.intents, 'интент', 'интента', 'интентов')} · ${s.runners} ${plural(s.runners, 'раннер', 'раннера', 'раннеров')} · роль ${esc(roleLabel())}</span></div><h1 tabindex="-1">${esc(p.name)}</h1><div class="project-head__sub">${esc(p.description)}</div></div>
      <div class="project-head__actions">
        <a class="btn btn--secondary" href="#/work?workspace=${esc(w.key)}">${icon('work')}Работа</a>
        <a class="btn btn--secondary" href="#/projects/${p.key}/settings">${icon('settings')}Настройки</a>
      </div>
    </header>
    <nav class="project-nav" aria-label="Разделы проекта">
      <div class="segmented">
        ${nav.map(([id, label]) => `<a href="#/projects/${p.key}/${id}" ${section === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
      </div>
    </nav>
    ${body}
  </div>`;
}

function projectOverview(p) {
  const intents = state.intents.filter(i => i.workspace === p.workspace && intentProjects(i).includes(p.key));
  const runners = state.runnerData.filter(r => r.project === p.key);
  const noRunner = !runners.length;
  const offline = runners.length > 0 && runners.every(r => r.status === 'offline');
  return `<div class="project-overview">
    <div class="stack">
      ${noRunner ? `<div class="runner-needed">${icon('server')}<span>Нужен раннер проекта <strong>${esc(p.name)}</strong>. Задачи этого проекта ждут машину.</span><button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">Подключить</button></div>` : offline ? `<div class="runner-needed">${icon('server')}<span>Раннер проекта <strong>${esc(p.name)}</strong> офлайн. Задачи ждут машину.</span><button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">Подключить снова</button></div>` : ''}
      <section class="card card--quiet">
        <div class="section-head"><div class="section-head__title">Последние интенты</div><div class="section-head__actions"><a class="btn btn--ghost btn--sm" href="#/work?workspace=${esc(p.workspace)}">Все в работе →</a></div></div>
        <div class="recent-list">
          ${intents.map(it => `<a class="recent-row" href="#/intents/${it.id}">${statusDot(it)}<span class="recent-row__title">${esc(it.title)}</span><span class="caption">${esc(intentProjects(it).map(k => getProject(k).name).join(', '))}</span><time>${esc(it.statusAge)}</time></a>`).join('') || '<p class="caption">Интентов с этим проектом пока нет.</p>'}
        </div>
      </section>
      <section class="card card--quiet">
        <div class="section-head"><div class="section-head__title">Раннеры проекта</div><div class="section-head__actions"><a class="btn btn--ghost btn--sm" href="#/projects/${p.key}/runners">Все →</a></div></div>
        <div class="runner-list">
          ${runners.map(r => `<div class="runner-row" style="padding-left:0;padding-right:0"><span class="runner-row__icon">${icon('server')}</span><div class="runner-row__body"><div class="runner-row__top"><span class="runner-row__name">${esc(r.name)}</span>${runnerStatus(r)}</div><div class="runner-row__meta"><span>${r.busy} из ${r.slots} слотов занято</span><span>heartbeat ${esc(r.heartbeat)}</span></div></div></div>`).join('') || '<p class="caption">Раннеров нет. Проект ждёт подключения.</p>'}
        </div>
      </section>
    </div>
    <aside class="stack">
      <section class="card card--quiet">
        <div class="section-head"><div class="section-head__title">О проекте</div></div>
        <div class="fact-list">
          <div class="fact-row"><span class="fact-row__label">Пространство</span><span class="fact-row__value">${esc(getWorkspace(p.workspace).name)}</span></div>
          <div class="fact-row"><span class="fact-row__label">Роль</span><span class="fact-row__value">${esc(getWorkspace(p.workspace).role)} · наследуется</span></div>
          <div class="fact-row"><span class="fact-row__label">Репозиторий</span><span class="fact-row__value mono" style="font-size:11px">${esc(p.repo)}</span></div>
          <div class="fact-row"><span class="fact-row__label">Ветка</span><span class="fact-row__value mono">${esc(p.branch)}</span></div>
          <div class="fact-row"><span class="fact-row__label">Интентов</span><span class="fact-row__value">${projectStats(p.key).intents} всего · ${projectStats(p.key).active} в работе</span></div>
        </div>
      </section>
      <section class="card card--quiet">
        <div class="section-head"><div class="section-head__title">Из памяти</div></div>
        <div class="recent-list">${state.memory.filter(m => m.workspace === p.workspace && (m.project === p.key || (m.projects || []).includes(p.key))).slice(0, 2).map(m => `<div class="recent-row"><span class="grow">${esc(m.text)}</span><span class="tag ${m.fresh ? 'tag--accent' : ''}">${esc(m.freshness)}</span></div>`).join('')}</div>
        <a class="health__link" href="#/memory" style="display:inline-block;margin-top:10px">Открыть память →</a>
      </section>
    </aside>
  </div>`;
}

function projectMembers(p) {
  const members = state.members[p.workspace] || [];
  return `<div class="banner banner--info" style="margin-bottom:14px">${icon('users', 'banner__icon')}<div class="banner__body"><div class="banner__title">Доступ наследуется от пространства «${esc(getWorkspace(p.workspace).name)}»</div><div class="banner__text">Состав и роли меняются в настройках пространства. Проект не хранит отдельную команду.</div></div><a class="btn btn--secondary btn--sm banner__action" href="#/workspace">Открыть пространство</a></div>
  <div class="table-wrap">
    <table class="data">
      <caption>${members.length} ${plural(members.length, 'участник', 'участника', 'участников')} пространства ${esc(getWorkspace(p.workspace).name)}</caption>
      <thead><tr><th scope="col">Участник</th><th scope="col">Роль</th><th scope="col">Последняя активность</th><th scope="col">В пространстве</th></tr></thead>
      <tbody>${members.map(m => `<tr>
        <td data-label="Участник"><div class="table-person">${avatar(m.name, 'avatar--sm')}<div><div class="table-person__name">${esc(m.name)}${m.login === '@anton' ? ' <span class="caption">(вы)</span>' : ''}</div><div class="table-person__login">${esc(m.login)}</div></div></div></td>
        <td data-label="Роль"><span class="chip">${esc(m.role)}</span></td>
        <td data-label="Активность">${esc(m.active)}</td>
        <td data-label="В пространстве">${esc(m.joined)}</td>
      </tr>`).join('')}</tbody>
    </table>
  </div>`;
}

function projectSettings(p) {
  const w = getWorkspace(p.workspace);
  return `<div class="settings-layout">
    <nav class="settings-nav" aria-label="Разделы настроек">
      <a href="#/projects/${p.key}" >Обзор</a>
      <a href="#/projects/${p.key}/members">Доступ</a>
      <a href="#/projects/${p.key}/settings" aria-current="page">Настройки</a>
      <a href="#/projects/${p.key}/runners">Раннеры</a>
    </nav>
    <div>
      <div class="banner banner--info" style="margin-bottom:14px">${icon('layers', 'banner__icon')}<div class="banner__body">Проект входит в пространство «${esc(w.name)}». Доступ и участники задаются на уровне пространства.</div></div>
      ${state.viewer ? `<div class="banner banner--info" style="margin-bottom:14px">${icon('eye', 'banner__icon')}<div class="banner__body">Вы наблюдатель: настройки видны, но изменить их может только владелец пространства.</div></div>` : ''}
      <section class="settings-section">
        <div class="settings-section__head"><div class="settings-section__title">Основное</div><div class="settings-section__sub">Название и описание видят все участники пространства.</div></div>
        <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Название</div></div><div class="setting-row__control"><input class="input" style="width:260px" value="${esc(p.name)}" aria-label="Название проекта" data-project-field="name" ${state.viewer ? 'disabled' : ''}></div></div>
        <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Ключ</div><div class="setting-row__desc">Ключ используется в ссылках и не меняется.</div></div><div class="setting-row__control"><span class="mono">${esc(p.key)}</span></div></div>
        <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Описание</div></div><div class="setting-row__control"><input class="input" style="width:320px" value="${esc(p.description)}" aria-label="Описание проекта" data-project-field="description" ${state.viewer ? 'disabled' : ''}></div></div>
        <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Ветка по умолчанию</div></div><div class="setting-row__control"><input class="input" style="width:180px" value="${esc(p.branch)}" aria-label="Ветка по умолчанию" data-project-field="branch" ${state.viewer ? 'disabled' : ''}></div></div>
        <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Память проекта</div><div class="setting-row__desc">Решения и правила поднимаются в новых интентах.</div></div><div class="setting-row__control">${switchHTML('project-memory', true, 'Память проекта')}</div></div>
        <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Уведомления</div><div class="setting-row__desc">Эскалации проекта приходят в приложение и на выбранные каналы.</div></div><div class="setting-row__control">${switchHTML('project-notify', true, 'Уведомления проекта')}</div></div>
      </section>
      ${state.viewer ? '' : `<div class="row" style="margin-top:16px"><button class="btn btn--primary" type="button" data-action="save-project" data-project="${p.key}">Сохранить</button><span class="caption">Изменения применяются к проекту, а не к интенту.</span></div>`}
    </div>
  </div>`;
}

function projectRunners(p) {
  const runners = state.runnerData.filter(r => r.project === p.key);
  return `<div class="stack">
    ${!runners.length ? `<div class="runner-needed">${icon('server')}<span>Нужен раннер проекта <strong>${esc(p.name)}</strong>. Задачи ждут машину.</span><button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">Подключить</button></div>` : ''}
    <div class="card card--quiet">
      <div class="section-head"><div class="section-head__title">Раннеры проекта</div><div class="section-head__actions">${!state.viewer ? `<button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">${icon('plus')}Подключить раннер</button>` : ''}</div></div>
      <div class="runner-list">
        ${runners.map(r => `<div class="runner-row" style="padding-left:0;padding-right:0"><span class="runner-row__icon">${icon('server')}</span><div class="runner-row__body"><div class="runner-row__top"><span class="runner-row__name">${esc(r.name)}</span>${runnerStatus(r)}</div><div class="runner-row__meta"><span>${esc(r.owner)}</span><span>·</span><span>heartbeat ${esc(r.heartbeat)}</span></div><div class="runner-row__slots" aria-hidden="true">${slotMarks(r)}</div></div><div class="runner-row__end"><a class="btn btn--ghost btn--sm" href="#/runners">Открыть</a></div></div>`).join('') || '<p class="caption">Раннеров пока нет.</p>'}
      </div>
    </div>
    ${!state.viewer ? `<div class="card card--quiet">
      <div class="section-head"><div class="section-head__title">Код регистрации</div></div>
      <p class="caption">Показывайте код только тому, кому доверяете машину. Код действует 15 минут.</p>
      <div class="row" style="margin-top:10px"><code class="mono" style="font-size:16px;letter-spacing:.08em">7F3K-2Q9M</code><button class="btn btn--secondary btn--sm" type="button" data-action="copy" data-copy="7F3K-2Q9M">${icon('copy')}Скопировать</button></div>
    </div>` : ''}
  </div>`;
}

/* ---------- Runners ---------- */
function runnerStatus(r) {
  if (r.paused) return `<span class="status status--wait">${dot('wait')}<span class="status__text">сборки на паузе</span></span>`;
  if (r.status === 'building') return `<span class="status status--live">${dot('live', true)}<span class="status__text">собирает</span></span>`;
  if (r.status === 'idle') return `<span class="status status--live">${dot('live')}<span class="status__text">простаивает</span></span>`;
  return `<span class="status status--danger">${dot('danger')}<span class="status__text">офлайн</span></span>`;
}
function slotMarks(r) {
  const marks = [];
  for (let i = 0; i < r.slots; i++) {
    if (i < r.busy) marks.push('<span class="slot slot--busy"></span>');
    else if (i < r.busy + r.reserved) marks.push('<span class="slot slot--reserved"></span>');
    else marks.push('<span class="slot"></span>');
  }
  return marks.join('');
}
function renderRunners() {
  const w = getWorkspace(state.workspace);
  const online = onlineRunners();
  const total = online.reduce((n, r) => n + r.slots, 0);
  const busy = online.reduce((n, r) => n + r.busy, 0);
  const reserved = online.reduce((n, r) => n + r.reserved, 0);
  const free = Math.max(0, total - busy - reserved);
  const queue = QUEUE.filter(q => q.workspace === state.workspace && q.lane === 'batch');
  return `<div class="page">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">Пространство: ${esc(w.name)} · ${w.projects.length} ${plural(w.projects.length, 'проект', 'проекта', 'проектов')} · ${online.length} из ${workspaceRunners().length} онлайн</div><h1 tabindex="-1">Раннеры</h1><p class="page-head__sub">Раннер привязан к проекту. Проект без раннера показывает, какой машины ему не хватает.</p></div>
      <div class="page-head__actions">${!state.viewer ? `<button class="btn btn--primary" type="button" data-action="open-connect">${icon('plus')}Подключить раннер</button>` : ''}</div>
    </header>

    <section class="card card--quiet" style="padding:0">
      <div class="capacity-hero">
        <div><div class="capacity-hero__num">${free}<span> / ${total}</span></div><div class="caption">слотов свободно прямо сейчас</div></div>
        <div class="capacity-hero__side">
          <div class="capacity-bar" role="img" aria-label="Занято ${busy}, зарезервировано ${reserved}, свободно ${free} из ${total} слотов">
            <span class="capacity-bar__batch" style="width:${total ? busy / total * 100 : 0}%"></span>
            <span class="capacity-bar__interactive" style="width:${total ? reserved / total * 100 : 0}%"></span>
          </div>
          <div class="capacity-legend"><span><i style="background:var(--info)"></i>сборки · ${busy}</span><span><i style="background:var(--accent-strong)"></i>ответы и запуск · ${reserved}</span><span><i style="background:var(--surface-muted);border:1px solid var(--border-strong)"></i>свободно · ${free}</span></div>
          <div class="caption">На каждом раннере зарезервирован минимум один слот под ответы и запуск. Ёмкость считается по пространству.</div>
        </div>
      </div>
    </section>

    <div class="section">
      <div class="section-head"><div class="section-head__title">Очередь по проектам</div><div class="section-head__meta">${queue.length} ${plural(queue.length, 'задача', 'задачи', 'задач')} в очереди сборок</div><div class="section-head__actions"><span class="caption">Позиция честная: обновляется при изменении ёмкости</span></div></div>
      <div class="table-wrap">
        <table class="data queue-table">
          <caption>Очередь работ: сборки; ответы и запуск идут отдельно</caption>
          <thead><tr><th scope="col">Позиция</th><th scope="col">Проект</th><th scope="col">Интент</th><th scope="col">Почему ждёт</th><th scope="col">Ожидание</th></tr></thead>
          <tbody>${queue.map(q => {
            const it = getIntent(q.intent);
            return `<tr><td data-label="Позиция"><span class="queue-pos">${q.pos}</span></td><td data-label="Проект">${projectChip(q.project)}</td><td data-label="Интент">${it ? `<a href="#/intents/${it.id}">${esc(it.title)}</a>` : esc(q.intent)}</td><td data-label="Почему ждёт">${esc(q.reason)}</td><td data-label="Ожидание">${esc(q.wait)}</td></tr>`;
          }).join('') || '<tr><td colspan="5">Очередь пуста.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div class="section">
      <div class="section-head"><div class="section-head__title">Раннеры по проектам</div><div class="section-head__actions"><span class="caption">heartbeat обновляется каждые 5 секунд</span></div></div>
      <div class="runner-project-list">
        ${workspaceProjects().map(p => {
          const runners = state.runnerData.filter(r => r.project === p.key);
          const usable = runners.some(r => r.status !== 'offline');
          const missing = !runners.length;
          return `<section class="runner-project-group">
            <div class="runner-project-head">${projectAvatar(p.key)}<div class="grow"><div class="runner-project__name">${esc(p.name)}</div><div class="runner-project__meta"><span class="mono">${esc(p.repo)}</span><span>·</span><span>${esc(p.branch)}</span></div></div>${usable ? `<span class="tag tag--accent">раннер есть</span>` : missing ? `<span class="tag tag--warning">нужен раннер</span>` : `<span class="tag tag--danger">раннер офлайн</span>`}${!state.viewer && !usable ? `<button class="btn btn--secondary btn--sm" type="button" data-action="open-connect" data-project="${esc(p.key)}">${icon('plus')}${missing ? 'Подключить' : 'Подключить снова'}</button>` : ''}</div>
            ${runners.length ? `<div class="runner-list">${runners.map(r => `<div class="runner-row">
              <span class="runner-row__icon">${icon('server')}</span>
              <div class="runner-row__body">
                <div class="runner-row__top"><span class="runner-row__name">${esc(r.name)}</span>${runnerStatus(r)}${r.status === 'building' ? `<span class="tag tag--accent">сборка</span>` : ''}</div>
                <div class="runner-row__meta"><span>${esc(r.owner)}</span><span>·</span><span>${esc(r.os)}</span><span>·</span><span>heartbeat ${esc(r.heartbeat)}</span><span>·</span><span>${esc(r.busy)} занято · ${esc(r.reserved)} зарезервировано · ${Math.max(0, r.slots - r.busy - r.reserved)} свободно</span></div>
                <div class="runner-row__slots" role="img" aria-label="${esc(r.name)}: ${r.busy} занято, ${r.reserved} зарезервировано, ${Math.max(0, r.slots - r.busy - r.reserved)} свободно">${slotMarks(r)}<span class="caption" style="margin-left:8px">${r.job ? esc(r.job) : 'задач нет'}</span></div>
              </div>
              <div class="runner-row__end">
                ${r.status === 'building' ? `<a class="btn btn--ghost btn--sm" href="#/intents/i-markdown">Задача</a>` : ''}
                ${r.status !== 'offline' && !state.viewer ? `<button class="btn btn--secondary btn--sm" type="button" data-action="${r.paused ? 'resume-runner' : 'pause-runner'}" data-runner="${r.id}">${icon(r.paused ? 'play' : 'pause')}${r.paused ? 'Продолжить' : 'Пауза'}</button>` : ''}
              </div>
            </div>`).join('')}</div>` : `<div class="runner-needed">${icon('server')}<span>Нужен раннер проекта <strong>${esc(p.name)}</strong>. Задачи этого проекта ждут машину.</span></div>`}
          </section>`;
        }).join('')}
      </div>
    </div>

    <div class="section">
      <div class="banner banner--info">${icon('lock', 'banner__icon')}<div class="banner__body"><div class="banner__title">Что видит центр</div><div class="banner__text">Статус, heartbeat, имя задачи, проект, ветку и сводку изменённых файлов. Проверки присылают код возврата и длительность; содержимое кода и логов остаётся на машине.</div></div></div>
    </div>
  </div>`;
}

/* ---------- Memory ---------- *//* ---------- Memory ---------- */
function memoryHref(m) {
  if (/INT-142/.test(m.source)) return '#/intents/i-markdown';
  if (/INT-128/.test(m.source)) return '#/intents/i-search';
  if (/INT-122/.test(m.source)) return '#/intents/i-done';
  if (/INT-137/.test(m.source)) return '#/intents/i-mobile';
  if (/INT-119/.test(m.source)) return '#/intents/i-failed';
  return '#/memory';
}
function renderMemory() {
  const q = state.memoryQuery.trim().toLowerCase();
  const filter = state.memoryFilter;
  const scoped = state.memory.filter(m => m.workspace === state.workspace);
  const rows = scoped.filter(m => {
    const matchQ = !q || [m.text, m.type, m.source].join(' ').toLowerCase().includes(q);
    const matchT = filter === 'all' || (filter === 'decision' && m.type === 'Решение') || (filter === 'rule' && m.type === 'Правило') || (filter === 'fact' && m.type === 'Факт') || (filter === 'episode' && m.type === 'Эпизод');
    return matchQ && matchT;
  });
  return `<div class="page">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">${dot('memory')}Пространство: ${esc(getWorkspace(state.workspace).name)} · ${scoped.length} утверждений · ${scoped.filter(m => m.fresh).length} свежих</div><h1 tabindex="-1">Память</h1><p class="page-head__sub">Решения и правила пространства. Свежесть видна до того, как на неё обопрётесь.</p></div>
      <div class="page-head__actions"><button class="btn btn--secondary" type="button" data-action="refresh-memory">${icon('refresh')}Проверить свежесть</button></div>
    </header>
    <div class="memory-cols">
      <div>
        <div class="memory-search">
          <div class="field"><label class="field__label" for="memorySearch">Поиск по памяти</label><input class="input" id="memorySearch" type="search" placeholder="Например: экспорт или приватность" value="${esc(state.memoryQuery)}" data-memory-search></div>
          <div class="field memory-type"><span class="field__label">Тип</span><div class="segmented" role="group" aria-label="Тип памяти">${[['all','Все'],['decision','Решения'],['rule','Правила'],['fact','Факты'],['episode','Эпизоды']].map(([id,label]) => `<button type="button" data-action="set-memory-filter" data-filter="${id}" aria-pressed="${filter === id}">${label}</button>`).join('')}</div></div>
        </div>
        <div class="memory-list" id="memoryList">
          ${rows.map(m => `<div class="memory-row" data-memory-row data-type="${esc(m.type)}" data-search="${esc([m.text, m.type, m.source, m.project, m.workspace].join(' ').toLowerCase())}">
            <div class="memory-row__top"><span class="tag ${m.type === 'Правило' ? 'tag--memory' : m.type === 'Факт' ? 'tag--info' : ''}">${esc(m.type)}</span>${freshnessBadge(m)}<span class="caption">${esc(m.date)}</span></div>
            <div class="memory-row__text">${esc(m.text)}</div>
            <div class="memory-row__meta"><a class="memory-row__source" href="${memoryHref(m)}">${esc(m.source)} →</a><span class="list-row__sep" aria-hidden="true"></span><span>${esc(getProject(m.project).name)}</span><span class="list-row__sep" aria-hidden="true"></span><span>${esc(getWorkspace(m.workspace).name)}</span><span class="list-row__sep" aria-hidden="true"></span><button class="btn btn--ghost btn--sm" type="button" data-action="open-memory" data-memory-index="${state.memory.indexOf(m)}">Почему так</button></div>
          </div>`).join('')}
          ${rows.length ? '' : '<div class="empty" style="padding:32px 16px"><div class="empty__title" style="font-size:16px">Ничего не нашлось</div><p class="empty__text">Попробуйте другое слово или снимите фильтр типа.</p></div>'}
        </div>
      </div>
      <aside class="memory-side">
        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Как это работает</div></div>
          <p class="caption" style="line-height:1.6">Память хранит решения, правила и проверенные факты. Источник и свежесть важнее формулировки: устаревшее утверждение помечается, а не исчезает молча.</p>
        </section>
        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Свежесть</div></div>
          <div class="stack" style="gap:8px">
            <div class="row">${dot('success')}<span class="caption">Свежо — проверено на текущем коде</span></div>
            <div class="row">${dot('wait')}<span class="caption">Устарело — код изменился, нужна перепроверка</span></div>
            <div class="row">${dot('idle')}<span class="caption">Не проверено — нет источника или проверки</span></div>
          </div>
        </section>
        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Где искать</div></div>
          <p class="caption" style="line-height:1.6">Память проекта, спецификации интентов и журнал приёмок. Полное содержимое кода остаётся на раннере.</p>
        </section>
      </aside>
    </div>
  </div>`;
}
function freshnessBadge(m) {
  if (m.fresh) return `<span class="tag tag--accent">свежо</span>`;
  if (m.freshness === 'устарело') return `<span class="tag tag--warning">устарело</span>`;
  return `<span class="tag">не проверено</span>`;
}
function applyMemoryFilterDom() {
  const list = document.getElementById('memoryList');
  if (!list) return;
  const q = state.memoryQuery.trim().toLowerCase();
  $$('[data-memory-row]', list).forEach(row => {
    const matchQ = !q || row.dataset.search.includes(q);
    const matchT = state.memoryFilter === 'all' || {
      'Решение': 'decision', 'Правило': 'rule', 'Факт': 'fact', 'Эпизод': 'episode'
    }[row.dataset.type] === state.memoryFilter;
    row.hidden = !(matchQ && matchT);
  });
}

/* ---------- Journal ---------- */
function renderJournal() {
  const all = [...state.notificationArchive, ...JOURNAL].filter(j => j.workspace === state.workspace);
  const f = state.journalFilter;
  const items = all.filter(j => f === 'all' || (f === 'read' && j.state === 'прочитано') || (f === 'resolved' && j.state === 'решено'));
  const days = [...new Set(items.map(i => i.day))];
  return `<div class="page page--narrow page--journal">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">Пространство: ${esc(getWorkspace(state.workspace).name)} · история без действий · ${all.length} ${plural(all.length, 'запись', 'записи', 'записей')}</div><h1 tabindex="-1">Журнал</h1><p class="page-head__sub">Здесь остаются решённые и прочитанные уведомления пространства. Активные решения живут в «Работе» и в колоколе.</p></div>
      <div class="page-head__actions"><a class="btn btn--secondary" href="#/work">${icon('work')}К работе</a></div>
    </header>
    <div class="filters journal-filters"><div class="segmented" role="group" aria-label="Фильтр журнала">${[['all','Все'],['read','Прочитано'],['resolved','Решено']].map(([id,label]) => `<button type="button" data-action="set-journal-filter" data-filter="${id}" aria-pressed="${f === id}">${label}<span class="segmented__count">${id === 'all' ? all.length : all.filter(x => id === 'read' ? x.state === 'прочитано' : x.state === 'решено').length}</span></button>`).join('')}</div><span class="filters__count">${items.length} ${plural(items.length, 'запись', 'записи', 'записей')}</span></div>
    ${items.length ? days.map(day => `<div class="section" style="margin-top:18px"><div class="section-head"><div class="section-head__title" style="font-size:12px;font-family:var(--font-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--text-faint)">${esc(day)}</div></div>
      <div class="notif-list">${items.filter(i => i.day === day).map(j => `<a class="notif-row" href="${j.href}"><span class="notif-row__icon">${icon(j.icon)}</span><span class="notif-row__body"><span class="notif-row__title">${esc(j.title)}</span><span class="notif-row__meta">${esc(j.meta)}<span class="tag ${j.state === 'решено' ? 'tag--accent' : ''}">${esc(j.state)}</span></span></span><span class="notif-row__when">${esc(j.when)}</span></a>`).join('')}</div>
    </div>`).join('') : `<div class="empty"><span class="empty__mark">${icon('inbox')}</span><div class="empty__title">${all.length ? 'В этом фильтре пусто' : 'Здесь пусто'}</div><p class="empty__text">${all.length ? 'Снимите фильтр или откройте все записи.' : 'В журнал попадают решённые и прочитанные уведомления. Активные — в колоколе и «Работе».'}</p><div class="empty__actions">${all.length ? `<button class="btn btn--secondary" type="button" data-action="set-journal-filter" data-filter="all">Показать все</button>` : `<a class="btn btn--primary" href="#/work">К работе</a>`}</div></div>`}
  </div>`;
}

/* ---------- Workspace ---------- *//* ---------- Workspace ---------- */
function renderWorkspace() {
  const w = getWorkspace(state.workspace);
  const members = state.members[w.key] || [];
  const projects = workspaceProjects();
  const runners = workspaceRunners();
  const owner = canManageWorkspace();
  const role = roleLabel();
  const roleNotice = state.role === 'owner' ? '' : state.role === 'admin'
    ? `Вы администратор инстанса. Настройки пространства меняет владелец; вам доступны агенты и диагностика.`
    : state.role === 'editor'
      ? `Вы редактор: создаёте интенты и отвечаете, но состав, роли, политику и опасную зону меняет владелец.`
      : `Вы наблюдатель: настройки видны, изменения недоступны.`;
  return `<div class="page page--workspace-settings">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">Пространство · ${projects.length} ${plural(projects.length, 'проект', 'проекта', 'проектов')} · ${esc(role)}</div><h1 tabindex="-1">${esc(w.name)}</h1><p class="page-head__sub">${esc(w.description)} Доступ наследуется проектами; один участник не заводится дважды.</p></div>
      <div class="page-head__actions">${owner ? `<button class="btn btn--primary" type="button" data-action="open-invite">${icon('users')}Пригласить</button>` : ''}</div>
    </header>
    ${roleNotice ? `<div class="banner ${state.role === 'viewer' ? 'banner--info' : 'banner--warning'}" role="status" style="margin-bottom:16px">${icon(state.role === 'viewer' ? 'eye' : 'lock', 'banner__icon')}<div class="banner__body"><div class="banner__title">${esc(role)}</div><div class="banner__text">${esc(roleNotice)}</div></div></div>` : ''}
    <div class="workspace-settings">
      <div class="stack">
        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Основное</div><div class="section-head__meta">Название, ключ и описание видят все участники</div></div>
          <div class="settings-form">
            <div class="field"><label class="field__label" for="wsName">Название</label><input class="input" id="wsName" value="${esc(w.name)}" data-workspace-field="name" ${owner ? '' : 'disabled'}></div>
            <div class="field"><label class="field__label" for="wsKey">Ключ</label><input class="input mono" id="wsKey" value="${esc(w.key)}" disabled><span class="field__help">Ключ используется в ссылках и не меняется.</span></div>
            <div class="field field--wide"><label class="field__label" for="wsDescription">Описание</label><textarea class="input" id="wsDescription" rows="2" data-workspace-field="description" ${owner ? '' : 'disabled'}>${esc(w.description)}</textarea></div>
          </div>
          ${owner ? `<div class="row" style="margin-top:12px"><button class="btn btn--primary" type="button" data-action="save-workspace">${icon('check')}Сохранить</button><span class="caption">Изменения применяются к пространству.</span></div>` : `<div class="caption" style="margin-top:12px">Только владелец может изменить основные данные.</div>`}
        </section>

        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Проекты пространства</div><div class="section-head__actions">${owner ? `<button class="btn btn--secondary btn--sm" type="button" data-action="open-project-create">${icon('plus')}Создать проект</button>` : `<a class="btn btn--ghost btn--sm" href="#/projects">Все проекты →</a>`}</div></div>
          <div class="project-list" style="border:0;background:transparent">
            ${projects.map(p => { const st = projectStats(p.key); const runner = runners.find(r => r.project === p.key); return `<a class="project-row" href="#/projects/${p.key}" style="padding-left:0;padding-right:0">${projectAvatar(p.key, 'avatar--sm')}<div class="project-row__body"><div class="project-row__name">${esc(p.name)}<span class="project-key">${esc(p.repo)}</span></div><div class="project-row__meta"><span>${esc(p.branch)}</span><span class="list-row__sep" aria-hidden="true"></span><span>${st.active} в работе</span><span class="list-row__sep" aria-hidden="true"></span><span>${runner ? esc(runner.name) : 'нужен раннер'}</span></div></div><div class="project-row__end">${runner ? runnerStatus(runner) : `<span class="tag tag--warning">нужен раннер</span>`}${icon('chevronRight')}</div></a>`; }).join('') || `<div class="empty empty--compact"><span class="empty__mark">${icon('projects')}</span><div class="empty__title">Проектов пока нет</div><p class="empty__text">Создайте первый репозиторий и привяжите раннер.</p>${owner ? `<button class="btn btn--primary btn--sm" type="button" data-action="open-project-create">${icon('plus')}Создать проект</button>` : ''}</div>`}
          </div>
        </section>

        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Участники пространства</div><div class="section-head__meta">${members.length} ${plural(members.length, 'участник', 'участника', 'участников')} · роли наследуются проектами</div><div class="section-head__actions">${owner ? `<button class="btn btn--ghost btn--sm" type="button" data-action="open-invite">${icon('plus')}Пригласить</button>` : ''}</div></div>
          <div class="table-wrap" style="border:0">
            <table class="data">
              <thead><tr><th scope="col">Участник</th><th scope="col">Роль</th><th scope="col">Активность</th><th scope="col"><span class="sr-only">Действия</span></th></tr></thead>
              <tbody>${members.map((m, i) => `<tr><td data-label="Участник"><div class="table-person">${avatar(m.name, 'avatar--sm')}<div><div class="table-person__name">${esc(m.name)}${m.login === '@anton' ? ' <span class="caption">(вы)</span>' : ''}</div><div class="table-person__login">${esc(m.login)} · ${esc(m.joined)}</div></div></div></td><td data-label="Роль"><span class="chip">${esc(m.login === '@anton' ? role : m.role)}</span></td><td data-label="Активность">${esc(m.active)}</td><td data-label="Действия">${owner && m.login !== '@anton' ? `<button class="icon-btn" type="button" data-action="member-menu" data-project="${w.key}" data-member="${i}" aria-label="Действия с участником ${esc(m.name)}">${icon('more')}</button>` : ''}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </section>
      </div>

      <aside class="stack">
        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Политика раннеров</div></div>
          <p class="caption" style="line-height:1.6;margin-bottom:10px">Новый проект получает раннер автоматически или ждёт явного подключения.</p>
          <div class="segmented" role="group" aria-label="Политика раннеров">
            <button type="button" data-action="set-workspace-policy" data-value="auto" aria-pressed="${(w.runnerPolicy || 'auto') === 'auto'}" ${owner ? '' : 'disabled'}>Автоматически</button>
            <button type="button" data-action="set-workspace-policy" data-value="manual" aria-pressed="${w.runnerPolicy === 'manual'}" ${owner ? '' : 'disabled'}>Вручную</button>
          </div>
          <div class="fact-list" style="margin-top:14px">
            <div class="fact-row"><span class="fact-row__label">Ваша роль</span><span class="fact-row__value">${esc(role)}</span></div>
            <div class="fact-row"><span class="fact-row__label">Раннеров</span><span class="fact-row__value">${runners.length} · ${onlineRunners().length} онлайн</span></div>
            <div class="fact-row"><span class="fact-row__label">Интерактивный резерв</span><span class="fact-row__value">${Math.round(w.reserved * 100)}%</span></div>
            <div class="fact-row"><span class="fact-row__label">Создано</span><span class="fact-row__value">${esc(w.created)}</span></div>
          </div>
        </section>

        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Интерактивная ёмкость</div></div>
          <div class="segmented" role="group" aria-label="Резерв под ответы">
            ${[10, 20, 30].map(n => `<button type="button" data-action="set-workspace-reserved" data-value="${n}" aria-pressed="${Math.round(w.reserved * 100) === n}" ${owner ? '' : 'disabled'}>${n}%</button>`).join('')}
          </div>
          <div class="caption" style="margin-top:8px">Слоты под ответы и запуск на каждом раннере. Остальное уходит сборкам.</div>
        </section>

        <section class="card card--quiet">
          <div class="section-head"><div class="section-head__title">Раннеры</div><div class="section-head__actions"><a class="health__link" href="#/runners">Все →</a></div></div>
          <div class="recent-list">${runners.map(r => `<div class="recent-row">${dot(r.status === 'offline' ? 'danger' : r.status === 'building' ? 'live' : 'success')}<span class="grow">${esc(r.name)} · ${esc(getProject(r.project).name)}</span><span class="caption">${r.busy}/${r.slots}</span></div>`).join('')}</div>
        </section>

        ${owner ? `<section class="card danger-zone">
          <div class="section-head"><div class="section-head__title">Опасная зона</div></div>
          <p class="caption" style="line-height:1.55">Архивирование остановит интенты и отвяжет проекты. Раннеры и код останутся на машинах.</p>
          <button class="btn btn--danger-link" type="button" data-action="open-delete-workspace">${icon('alert')}Архивировать пространство</button>
        </section>` : ''}
      </aside>
    </div>
  </div>`;
}

/* ---------- Settings ---------- *//* ---------- Settings ---------- */
function switchHTML(id, checked, label, attrs = '') {
  return `<button class="switch" type="button" role="switch" aria-checked="${checked}" aria-label="${esc(label)}" data-action="toggle-switch" data-switch="${esc(id)}" ${attrs}><span class="switch__track"><span class="switch__knob"></span></span></button>`;
}
function renderSettings() {
  const s = state.settings;
  return `<div class="page page--settings">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">${esc(getWorkspace(state.workspace).name)} · ${esc(roleLabel())} · профиль из Pocket ID</div><h1 tabindex="-1">Настройки</h1><p class="page-head__sub">Тема, язык, время и поведение приложения. Изменения сохраняются сразу.</p></div>
    </header>
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="Разделы настроек">
        <a href="#/settings" aria-current="page">Общие</a>
        <a href="#/settings/notifications">Уведомления</a>
        ${state.role === 'admin' ? `<a href="#/agents">Агенты</a>` : ''}
      </nav>
      <div>
        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Профиль</div><div class="settings-section__sub">Имя и аватар приходят из Pocket ID; в продукте они не редактируются.</div></div>
          <div class="setting-row"><div class="row">${avatar('Антон Соколов', 'avatar--lg')}<div><div class="setting-row__label">Антон Соколов</div><div class="setting-row__desc mono">@anton · ${esc(roleLabel().toLowerCase())} «${esc(getWorkspace(state.workspace).name)}»</div></div></div><div class="setting-row__control"><button class="btn btn--secondary btn--sm" type="button" data-action="pocket-id">Открыть Pocket ID</button></div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Часовой пояс</div><div class="setting-row__desc">Используется для времени в интерфейсе и тихих часов.</div></div><div class="setting-row__control"><button class="btn btn--secondary" type="button" data-action="open-tz" aria-haspopup="dialog" aria-expanded="${state.pop === 'tz'}">${icon('globe')}${esc(s.tz)}${icon('chevronDown')}</button></div></div>
        </section>

        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Пространство</div><div class="settings-section__sub">Активное пространство задаёт проекты, раннеры и участников.</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">${esc(getWorkspace(state.workspace).name)}</div><div class="setting-row__desc">${getWorkspace(state.workspace).projects.length} ${plural(getWorkspace(state.workspace).projects.length, 'проект', 'проекта', 'проектов')} · роль ${esc(roleLabel())}. Доступ к проектам наследуется.</div></div><div class="setting-row__control"><a class="btn btn--secondary btn--sm" href="#/workspace">Открыть пространство ${icon('chevronRight')}</a></div></div>
        </section>
        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Интерфейс</div><div class="settings-section__sub">Обе темы равноправны; светлая не является фильтром.</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Тема</div><div class="setting-row__desc">Тёмная — по умолчанию. Системная следует настройке устройства.</div></div><div class="setting-row__control"><div class="segmented" role="group" aria-label="Тема">
            <button type="button" data-action="set-theme" data-theme="dark" aria-pressed="${s.theme !== 'light' && s.theme !== 'system'}">Тёмная</button>
            <button type="button" data-action="set-theme" data-theme="light" aria-pressed="${s.theme === 'light'}">Светлая</button>
            <button type="button" data-action="set-theme" data-theme="system" aria-pressed="${s.theme === 'system'}">Системная</button>
          </div></div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Язык</div><div class="setting-row__desc">Русский — основной. English — зеркальный интерфейс.</div></div><div class="setting-row__control"><div class="segmented" role="group" aria-label="Язык интерфейса"><button type="button" data-action="set-setting" data-key="lang" data-value="ru" aria-pressed="${s.lang === 'ru'}">Русский</button><button type="button" data-action="set-setting" data-key="lang" data-value="en" aria-pressed="${s.lang === 'en'}">English</button></div></div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Анимация</div><div class="setting-row__desc">Декоративное движение: орб, пульсы. Статусные значения остаются.</div></div><div class="setting-row__control">${switchHTML('motion', s.motion, 'Анимация')}</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Плотность</div><div class="setting-row__desc">Комфортная ширина строк; компактная — для больших экранов.</div></div><div class="setting-row__control"><div class="segmented" role="group" aria-label="Плотность интерфейса"><button type="button" data-action="set-setting" data-key="density" data-value="comfortable" aria-pressed="${s.density === 'comfortable'}">Комфортная</button><button type="button" data-action="set-setting" data-key="density" data-value="compact" aria-pressed="${s.density === 'compact'}">Компактная</button></div></div></div>
        </section>

        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Приложение</div><div class="settings-section__sub">Установка на домашний экран и офлайн-чтение.</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Установить приложение</div><div class="setting-row__desc">Отдельное окно, офлайн-оболочка и уведомления. Предлагаем после второго визита, не на первом экране.</div></div><div class="setting-row__control"><button class="btn btn--secondary btn--sm" type="button" data-action="install-pwa">${icon('download')}Установить</button></div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Обновления</div><div class="setting-row__desc">Тост «Доступна новая версия» появляется только при реальном обновлении. Обновление откладывается при открытой форме.</div></div><div class="setting-row__control"><span class="tag tag--accent">актуально</span></div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Уведомления</div><div class="setting-row__desc">Каналы, события и тихие часы.</div></div><div class="setting-row__control"><a class="btn btn--secondary btn--sm" href="#/settings/notifications">Настроить ${icon('chevronRight')}</a></div></div>
        </section>
        <p class="caption" style="margin-top:14px">Изменения сохраняются сразу; ошибка откатывает выбор и объясняет причину. В демо-макете значения не уходят на сервер.</p>
      </div>
    </div>
  </div>`;
}

function renderNotificationSettings() {
  const s = state.settings;
  const events = [
    ['questions', 'Вопрос ждёт ответа'],
    ['acceptance', 'Готова приёмка'],
    ['failed', 'Проверка не прошла'],
    ['runner', 'Раннер офлайн'],
    ['invite', 'Приглашение в проект']
  ];
  return `<div class="page page--settings">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow"><a href="#/settings">Настройки</a> / уведомления</div><h1 tabindex="-1">Уведомления</h1><p class="page-head__sub">В приложении — всегда. Push только для решений, прогресс остаётся в приложении.</p></div>
    </header>
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="Разделы настроек">
        <a href="#/settings">Общие</a>
        <a href="#/settings/notifications" aria-current="page">Уведомления</a>
        ${state.role === 'admin' ? `<a href="#/agents">Агенты</a>` : ''}
      </nav>
      <div>
        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Каналы</div><div class="settings-section__sub">Событие × канал. В приложении выключить нельзя: это основной журнал решений.</div></div>
          <div style="padding:4px 20px 16px;overflow-x:auto" data-allow-scroll>
            <table class="channel-table">
              <caption class="sr-only">Каналы уведомлений по событиям</caption>
              <thead><tr><th scope="col">Событие</th><th scope="col">В приложении</th><th scope="col">Web Push</th><th scope="col">Telegram</th><th scope="col">Email</th></tr></thead>
              <tbody>${events.map(([id, label]) => `<tr><td data-label="${label}">${label}</td><td data-short="В прил."><span class="channel-always">вкл</span></td>${['push', 'telegram', 'email'].map(ch => `<td data-short="${ch === 'push' ? 'Push' : ch === 'telegram' ? 'TG' : 'Email'}">${switchHTML('channel-' + id + '-' + ch, s.channels[id][ch], label + ': ' + ch, `data-event="${id}" data-channel="${ch}"`)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Тихие часы</div><div class="settings-section__sub">Ночью проходят только вопросы, которые блокируют работу.</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Не беспокоить</div><div class="setting-row__desc">По часовому поясу профиля: ${esc(s.tz)}.</div></div><div class="setting-row__control">${switchHTML('quiet', s.quiet, 'Тихие часы')}</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Интервал</div></div><div class="setting-row__control"><input class="input setting-select" type="time" style="width:110px" aria-label="Тихие часы с" value="${esc(s.quietFrom)}" data-setting="quietFrom"><span class="caption">до</span><input class="input setting-select" type="time" style="width:110px" aria-label="Тихие часы до" value="${esc(s.quietTo)}" data-setting="quietTo"></div></div>
        </section>

        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Разрешение браузера</div><div class="settings-section__sub">Разрешение спрашивается один раз и только в понятный момент.</div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">Web Push</div><div class="setting-row__desc">${s.pushPermission === 'granted' ? 'Разрешено в браузере. Подписка привязана к этому устройству.' : 'Разрешение выключено. In-app уведомления продолжают работать.'}</div></div><div class="setting-row__control"><span class="tag ${s.pushPermission === 'granted' ? 'tag--accent' : 'tag--warning'}">${s.pushPermission === 'granted' ? 'разрешено' : 'выключено'}</span><button class="btn btn--secondary btn--sm" type="button" data-action="check-push">Проверить</button></div></div>
          <div class="setting-row"><div class="setting-row__body"><div class="setting-row__label">In-app</div><div class="setting-row__desc">Всегда включено. Решения остаются в колоколе и «Работе», пока не решены.</div></div><div class="setting-row__control"><span class="tag tag--accent">всегда</span></div></div>
        </section>

        <section class="settings-section">
          <div class="settings-section__head"><div class="settings-section__title">Устройства</div><div class="settings-section__sub">Подписка хранится на сервере и привязана к устройству.</div></div>
          <div class="device-row">${icon('device')}<div><div>${esc(s.device)}</div><div class="device-row__meta">push · последняя доставка сегодня, 13:38</div></div><span class="tag tag--accent">это устройство</span><button class="btn btn--ghost btn--sm" type="button" data-action="remove-device">Удалить</button></div>
          <div class="device-row">${icon('device')}<div><div>MacBook · Chrome</div><div class="device-row__meta">push · последняя доставка 6 декабря, 18:42</div></div><button class="btn btn--ghost btn--sm" type="button" data-action="remove-device">Удалить</button></div>
        </section>
        <p class="caption" style="margin-top:14px">Пароля нет; каналы и тихие часы применяются к профилю, а не к браузеру.</p>
      </div>
    </div>
  </div>`;
}

/* ---------- Agents ---------- */
function renderAgents() {
  if (state.role !== 'admin') {
    return `<div class="page"><header class="page-head"><div class="page-head__text"><div class="page-head__eyebrow">Администрирование · только администратор инстанса</div><h1 tabindex="-1">Агенты</h1><p class="page-head__sub">Каталог ролей, которые работают на раннере. Доступ к настройке есть только у администратора инстанса.</p></div></header><div class="admin-gate"><span class="empty__mark">${icon('lock')}</span><div class="empty__title">Нужны права администратора</div><p class="empty__text">Вы ${esc(roleLabel())}. Переключите роль на администратора в меню «Демо», чтобы увидеть каталог, навыки и редактирование.</p><div class="empty__actions"><button class="btn btn--primary" type="button" data-action="set-role" data-role="admin">${icon('key')}Войти как администратор</button><a class="btn btn--secondary" href="#/work">К работе</a></div></div></div>`;
  }
  return `<div class="page">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">Администрирование · ${esc(roleLabel())} · ${state.agents.length} агентов</div><h1 tabindex="-1">Агенты</h1><p class="page-head__sub">Кто выполняет работу и какие навыки включены. Выключенный агент не теряет историю запусков.</p></div>
      ${!state.viewer ? `<div class="page-head__actions"><button class="btn btn--primary" type="button" data-action="new-agent">${icon('plus')}Добавить агента</button></div>` : ''}
    </header>
    <div class="work-list" style="background:var(--surface)">
      ${state.agents.map((a, i) => `<div class="agent-row">
        <span class="agent-row__icon">${icon(i === 2 ? 'shield' : i === 4 ? 'checkCircle' : i === 1 ? 'layers' : i === 0 ? 'search' : 'edit')}</span>
        <div class="agent-row__body">
          <div class="agent-row__name">${esc(a.name)}<span class="tag ${a.enabled ? 'tag--accent' : ''}">${a.enabled ? 'включён' : 'выключен'}</span></div>
          <div class="agent-row__meta">${esc(a.role)} · ${esc(a.runs)}</div>
          <div class="agent-row__skills">${a.skills.map(s => `<span class="tag">${esc(s)}</span>`).join('')}</div>
        </div>
        <div class="agent-row__end">
          <span class="caption">${esc(a.updated)}</span>
          ${!state.viewer ? `<button class="btn btn--secondary btn--sm" type="button" data-action="edit-agent" data-agent="${i}">${icon('edit')}Изменить</button>` : ''}
          ${!state.viewer ? switchHTML('agent-' + i, a.enabled, 'Агент ' + a.name, `data-agent-index="${i}"`) : `<span class="tag ${a.enabled ? 'tag--accent' : ''}">${a.enabled ? 'включён' : 'выключен'}</span>`}
        </div>
      </div>`).join('')}
    </div>
    <p class="caption" style="margin-top:14px">Навыки — общие для проекта. Агент не отдельный бот: это роль в команде, которая работает на раннере и оставляет след в журнале.</p>
  </div>`;
}

/* ---------- CLI ---------- */
function renderCLI() {
  return `<div class="page">
    <header class="page-head">
      <div class="page-head__text"><div class="page-head__eyebrow">Пространство: ${esc(getWorkspace(state.workspace).name)} · терминал</div><h1 tabindex="-1">CLI</h1><p class="page-head__sub">Четыре задачи теми же словами: работа, открыть, ответить, повторить. Пространство передаётся флагом, человеческий вывод по умолчанию.</p></div>
    </header>
    <div class="cli-hero">
      <div class="terminal">
        <div class="terminal__bar"><span class="terminal__dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="terminal__title">anton@macbook-antona · zsh</span><span class="grow"></span><span class="terminal__title">intentra 0.9</span></div>
        <div class="terminal__body">
<span class="cmd">intentra work --workspace platform</span>
<span class="out">Требует вас · Платформа · 4 проекта</span>
<span class="wait">  ● 3 вопроса  </span><span class="out">Выгрузка интентов в Markdown   INT-142 · backend, api, web</span>
<span class="bad">  ● Сбой       </span><span class="out">Ретраи раннера                 INT-131 · api</span>
<span class="dim">  ○ Раннер     web не подключён · 2 задачи ждут машину</span>
<span class="gap"></span>
<span class="out">В работе · 2   В очереди · 1   Завершено сегодня · 0</span>
<span class="dim">Ответы и запуск идут вне очереди сборок.</span>
<span class="gap"></span>
<span class="cmd">intentra open INT-142</span>
<span class="live">Исполнение</span><span class="out"> · ждёт ответа · 4 мин в состоянии</span>
<span class="out">Пространство: Платформа · проекты backend, api, web</span>
<span class="out">Задача 2 из 5 · backend · парсер Markdown · macbook-antona</span>
<span class="out">Следующее: дописать историю статусов, поднять endpoint, передать web</span>
<span class="dim">Открыть в браузере: /intents/i-markdown?q=q3</span>
<span class="gap"></span>
<span class="cmd">intentra answer INT-142</span>
<span class="out">? Какие проекты затронуть?</span>
<span class="live">  › backend, api и web</span><span class="dim">  3 проекта · рекомендация</span>
<span class="out">? Куда сохранять экспорт Markdown?</span>
<span class="live">  › В папку проекта</span><span class="dim">  docs/exports/ · попадёт в историю git (рекомендация)</span>
<span class="out">? Нужна ли в выгрузке история статусов?</span>
<span class="live">  › Да, блок в конце</span><span class="dim">  видно, как интент двигался (рекомендация)</span>
<span class="out">    Только текущий статус</span>
<span class="out">Не знаю, решите сами</span>
<span class="gap"></span>
<span class="ok">✓ Ответы отправлены. Исполнение продолжается.</span>
<span class="dim">Состав: backend, api, web. Уведомление снято. Ссылка: /intents/i-markdown</span>
<span class="gap"></span>
<span class="cmd">intentra retry INT-131</span>
<span class="bad">Проверка не прошла</span><span class="out"> · lint · попытка 2 из 3</span>
<span class="out">Находка: неиспользуемый импорт · crates/runner/src/runner.rs:42</span>
<span class="wait">Повтор поставлен в очередь · позиция 2 · ≈ 8–15 мин</span>
<span class="dim">Повтор начнётся с последнего шага. Вывод останется на раннере:</span>
<span class="dim">  intentra logs INT-131 --gate lint</span>
<span class="gap"></span>
<span class="cmd">intentra runners --workspace platform</span>
<span class="out">backend  macbook-antona  </span><span class="live">собирает</span><span class="out">     1 из 2 · резерв 1 · heartbeat 3 с</span>
<span class="out">api      ci-builder      </span><span class="bad">офлайн</span><span class="out">       0 из 2 · heartbeat 42 мин назад</span>
<span class="out">infra    studio-mac      </span><span class="live">простаивает</span><span class="out">  0 из 4 · резерв 1 · heartbeat 8 с</span>
<span class="bad">web      нет раннера     </span><span class="dim">           2 задачи ждут машину</span>
<span class="dim">Очередь: 2 сборки · слоты для ответов и запуска свободны.</span>
<span class="gap"></span>
<span class="cmd">intentra memory --workspace platform --type decision</span>
<span class="out">Экспорт Markdown сохраняется в docs/exports проекта</span>
<span class="dim">  backend · свежо · INT-142 · ответ на вопрос 1</span>
<span class="out">Публичный API меняется только с обратной совместимостью</span>
<span class="dim">  api · свежо · INT-128 · приёмка</span>
<span class="gap"></span>
<span class="cmd">intentra help</span>
<span class="out">work  open  answer  retry  runners  memory  help</span>
<span class="dim">Флаги: --workspace, --json, --no-color. Паролей и токенов в выводе нет.</span>
<span class="gap"></span>
<span class="cmd">intentra work --workspace platform --json</span>
<span class="out">{"workspace":"platform","projects":4,"attention":4,"queue":2}</span>
</div>
      </div>
      <aside class="cli-side">
        <section class="cli-note"><div class="cli-note__title">${icon('work')}Создать</div><div class="cli-note__text"><span class="cli-cmd">intentra new "Выгрузка в Markdown" --workspace platform</span><br>Откроет интент и начнёт обсуждение.</div></section>
        <section class="cli-note"><div class="cli-note__title">${icon('eye')}Увидеть</div><div class="cli-note__text"><span class="cli-cmd">intentra work --workspace platform</span><br>Решения, проекты в scope и очередь. Статус всегда словами.</div></section>
        <section class="cli-note"><div class="cli-note__title">${icon('message')}Ответить</div><div class="cli-note__text"><span class="cli-cmd">intentra answer INT-142</span><br>Все вопросы сразу, рекомендация отмечена, «решите сами» доступно.</div></section>
        <section class="cli-note"><div class="cli-note__title">${icon('refresh')}Восстановить</div><div class="cli-note__text"><span class="cli-cmd">intentra retry INT-131</span><br>Повтор с последнего шага; причина падения названа.</div></section>
        <section class="cli-note"><div class="cli-note__title">${icon('memory')}Помнить</div><div class="cli-note__text"><span class="cli-cmd">intentra memory --type decision</span><br>Источник, свежесть и проект. Полное содержимое остаётся на раннере.</div></section>
        <section class="cli-note"><div class="cli-note__title">${icon('terminal')}Для машин</div><div class="cli-note__text"><span class="cli-cmd">--json</span> и <span class="cli-cmd">--no-color</span>; стабильные exit codes; ссылка на точный веб-адрес в каждой команде. Паролей в выводе нет.</div></section>
      </aside>
    </div>
  </div>`;
}

/* __SCREENS_END__ */


/* ---------- Overlays ---------- */
function overlaysHTML(route) {
  const parts = [];
  if (state.pop) parts.push(popoverHTML(route));
  if (state.palette) parts.push(paletteHTML());
  if (state.dialog) parts.push(dialogHTML());
  if (state.sheet) parts.push(sheetHTML(route));
  parts.push(toastsHTML());
  return parts.join('');
}

function toastsHTML() {
  if (!state.toasts.length) return '<div class="toasts" aria-live="polite"></div>';
  return `<div class="toasts" aria-live="polite">${state.toasts.map(t => `<div class="toast" role="status">
    <span class="toast__icon">${icon('checkCircle')}</span>
    <div class="toast__text"><div class="toast__title">${esc(t.title)}</div>${t.sub ? `<div class="toast__sub">${esc(t.sub)}</div>` : ''}</div>
    <button class="toast__close" type="button" data-action="toast-close" data-id="${t.id}" aria-label="Закрыть уведомление">${icon('close')}</button>
  </div>`).join('')}</div>`;
}

function priorityTargetValue() {
  if (!state.priorityTarget) return 'normal';
  if (state.priorityTarget.kind === 'create') return state.createPriority;
  const it = getIntent(state.priorityTarget.id);
  return it ? it.priority : 'normal';
}
function priorityOptionsHTML() {
  const current = priorityTargetValue();
  const action = state.priorityTarget?.kind === 'create' ? 'set-create-priority' : 'set-priority';
  const id = state.priorityTarget?.id || '';
  return priorityLevels.map(k => `<button class="priority-option" type="button" role="menuitemradio" aria-checked="${current === k}" data-action="${action}" ${id ? `data-intent="${esc(id)}"` : ''} data-priority="${k}">
    ${priorityIcon(k, 'priority-icon--menu')}
    <span class="priority-option__body"><span class="priority-option__label">${esc(priorityWord(k))}</span><span class="priority-option__consequence">${esc(priorityConsequences[k])}</span></span>
    ${current === k ? `<span class="priority-option__check">${icon('check')}</span>` : ''}
  </button>`).join('');
}
function priorityPopover() {
  const pos = state.priorityPos || {};
  return `${popCatcher()}<div class="popover pop-priority" role="menu" aria-label="Приоритет" style="left:${Number(pos.left) || 12}px;top:${Number(pos.top) || 64}px;transform:none;width:300px">
    <div class="pop-priority__head"><div class="label">Приоритет</div><div class="caption">Меняет порядок в очереди</div></div>
    <div class="priority-options">${priorityOptionsHTML()}</div>
  </div>`;
}
function prioritySheet() {
  return `<section class="sheet priority-sheet" role="dialog" aria-modal="true" aria-labelledby="priorityTitle">
    <div class="sheet__handle" aria-hidden="true"></div>
    <div class="sheet__head"><h2 class="sheet__title" id="priorityTitle">Приоритет</h2><button class="icon-btn sheet__close" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <div class="sheet__body"><p class="caption" style="margin-bottom:10px">Меняет порядок в очереди. Цвет и форма помогают, но выбор называет уровень словом.</p><div class="priority-options">${priorityOptionsHTML()}</div></div>
    <div class="sheet__foot"><button class="btn btn--ghost" type="button" data-action="close-sheet">Отмена</button></div>
  </section>`;
}
function placePriorityPopover(el) {
  const appRect = document.getElementById('app').getBoundingClientRect();
  const appEl = document.getElementById('app');
  const scale = appRect.width / (appEl.offsetWidth || 1) || 1;
  const r = el.getBoundingClientRect();
  const width = 300, height = 292;
  let left = (r.left - appRect.left) / scale;
  let top = (r.bottom - appRect.top) / scale + 6;
  left = Math.max(12, Math.min(left, (appEl.offsetWidth || 1440) - width - 12));
  if (top + height > (appEl.offsetHeight || 900) - 12) top = Math.max(12, (r.top - appRect.top) / scale - height - 6);
  state.priorityPos = { left, top };
}
function focusPriorityOption() {
  const current = document.querySelector('.pop-priority .priority-option[aria-checked="true"], .priority-sheet .priority-option[aria-checked="true"]');
  const first = document.querySelector('.pop-priority .priority-option, .priority-sheet .priority-option');
  (current || first)?.focus({ preventScroll: true });
}
function focusPriorityTrigger() {
  const t = state.priorityTarget;
  const sel = t?.kind === 'create' ? '[data-priority-trigger="create"]' : `[data-priority-trigger="${t?.id || ''}"]`;
  const el = [...document.querySelectorAll(sel)].find(node => node.offsetParent !== null);
  el?.focus({ preventScroll: true });
}
function closePriority(returnFocus = true) {
  state.pop = null; state.sheet = null; render();
  if (returnFocus) setTimeout(focusPriorityTrigger, 30);
}
function openPriority(el, kind, id = '') {
  if (state.viewer) return;
  state.priorityTarget = { kind, id };
  if (state.frame === 'phone') { state.sheet = 'priority'; state.pop = null; }
  else { placePriorityPopover(el); state.pop = 'priority'; state.sheet = null; }
  render();
  setTimeout(focusPriorityOption, 30);
}

/* ---------- Overlays ---------- */
function popoverHTML(route) {
  if (state.pop === 'priority') return priorityPopover();
  if (state.pop === 'bell') return bellPopover();
  if (state.pop === 'user') return userPopover();
  if (state.pop === 'workspace') return workspacePopover();
  if (state.pop === 'scope') return scopePopover();
  if (state.pop === 'project-filter') return projectFilterPopover();
  if (state.pop === 'overflow') return overflowPopover(route);
  if (state.pop === 'tz') return tzPopover();
  return '';
}
function popCatcher() { return '<div class="pop-catcher" data-action="close-pop" aria-hidden="true"></div>'; }

function bellPopover() {
  const items = unseenAttention();
  return `${popCatcher()}<section class="popover pop-bell" id="bellPopover" role="dialog" aria-label="Уведомления">
    <div class="pop-bell__head"><span class="pop-bell__title">Новые уведомления</span><span class="badge-count" aria-label="${items.length} новых">${items.length}</span><button class="icon-btn" type="button" data-action="close-pop" aria-label="Закрыть уведомления" style="width:30px;height:30px">${icon('close')}</button></div>
    <div class="pop-bell__list">
      ${items.length ? items.map(item => `<a class="bell-row" href="${attentionHref(item)}" data-notification="${esc(item.id)}">
        <span class="bell-row__dot">${dot(item.tone, item.kind === 'questions')}</span>
        <span class="bell-row__body"><span class="bell-row__title"><strong>${esc(item.title)}</strong></span><span class="bell-row__meta">${esc(item.meta || '')}</span></span>
        <span class="bell-row__when">${esc(item.age)}</span>
      </a>`).join('') : `<div class="pop-bell__empty">Новых уведомлений нет. Открытые решения — в «Работе».</div>`}
    </div>
    <div class="pop-bell__foot"><a href="#/notifications">Журнал →</a></div>
  </section>`;
}

function userPopover() {
  return `${popCatcher()}<div class="popover pop-user" role="menu" aria-label="Меню пользователя">
    <div class="pop-user__head">${avatar('Антон Соколов', 'avatar--lg')}<div><div class="pop-user__name">Антон Соколов</div><div class="pop-user__login mono">@anton · ${esc(roleLabel().toLowerCase())}</div></div></div>
    <div class="menu" role="none">
      <a class="menu__item" role="menuitem" href="#/workspace">${icon('layers')}Пространство «${esc(getWorkspace(state.workspace).name)}»</a>
      <a class="menu__item" role="menuitem" href="#/settings">${icon('settings')}Настройки</a>
      <a class="menu__item" role="menuitem" href="#/settings/notifications">${icon('bell')}Уведомления</a>
      <a class="menu__item" role="menuitem" href="#/notifications">${icon('inbox')}Журнал</a>
      <div class="menu__sep" role="none"></div>
      <button class="menu__item" type="button" role="menuitem" data-action="toggle-theme">${icon(state.theme === 'dark' ? 'sun' : 'moon')}Тема: ${state.theme === 'dark' ? 'светлая' : 'тёмная'}<span class="menu__meta">⌘⇧L</span></button>
      <button class="menu__item" type="button" role="menuitem" data-action="toggle-viewer">${icon('eye')}${state.viewer ? 'Выйти из режима наблюдателя' : 'Режим наблюдателя'}<span class="menu__meta">${state.viewer ? 'вкл' : ''}</span></button>
      <div class="menu__sep" role="none"></div>
      <button class="menu__item menu__item--danger" type="button" role="menuitem" data-action="logout">${icon('logout')}Выйти</button>
    </div>
  </div>`;
}

function workspacePopover() {
  return `${popCatcher()}<div class="popover pop-project pop-workspace" role="dialog" aria-label="Переключение пространства">
    <div class="pop-project__head"><div class="label">Пространства</div><div class="caption">Пространство задаёт проекты, раннеры и доступ.</div></div>
    <div class="pop-project__list">
      ${WORKSPACES.map(w => `<button class="pop-project__row" type="button" role="menuitemradio" aria-checked="${state.workspace === w.key}" data-action="select-workspace" data-workspace="${w.key}">
        <span class="avatar avatar--project" aria-hidden="true">${esc(w.short)}</span>
        <span class="pop-project__body"><span class="pop-project__name">${esc(w.name)}</span><span class="pop-project__meta">${esc(w.role)} · ${w.projects.length} ${plural(w.projects.length, 'проект', 'проекта', 'проектов')} · ${(state.members[w.key] || []).length} ${plural((state.members[w.key] || []).length, 'участник', 'участника', 'участников')}</span></span>
        ${state.workspace === w.key ? `<span class="pop-project__check">${icon('check')}</span>` : ''}
      </button>`).join('')}
    </div>
    <div class="pop-project__foot"><a href="#/workspace">${icon('settings')}Настройки пространства</a></div>
  </div>`;
}

function scopePopover() {
  const projects = workspaceProjects();
  const w = getWorkspace(state.workspace);
  const row = (key, name, meta, selected) => `<button class="pop-project__row" type="button" role="menuitemradio" aria-checked="${selected}" data-action="select-scope" data-scope="${key}">
    ${key === 'auto' ? `<span class="avatar avatar--mint">${icon('agents')}</span>` : key === 'all' ? `<span class="avatar avatar--project">${esc(w.short)}</span>` : projectAvatar(key)}
    <span class="pop-project__body"><span class="pop-project__name">${esc(name)}</span><span class="pop-project__meta">${esc(meta)}</span></span>
    ${selected ? `<span class="pop-project__check">${icon('check')}</span>` : ''}
  </button>`;
  return `${popCatcher()}<div class="popover pop-project pop-scope" role="dialog" aria-label="Проекты интента">
    <div class="pop-project__head"><div class="label">Проекты интента</div><div class="caption">Задачи распределятся по выбранным проектам.</div></div>
    <div class="pop-project__list">
      ${row('auto', 'Ассистент определит', 'Определит состав и подтвердит первым вопросом', state.createScope === 'auto')}
      ${projects.map(p => row(p.key, p.name, p.repo, state.createScope === p.key)).join('')}
      ${row('all', `Все проекты (${projects.length})`, `Пространство «${w.name}» · явный выбор`, state.createScope === 'all')}
    </div>
  </div>`;
}

function projectFilterPopover() {
  const projects = workspaceProjects();
  return `${popCatcher()}<div class="popover pop-project" role="dialog" aria-label="Фильтр проектов">
    <div class="pop-project__head"><div class="label">Проекты в списке</div><div class="caption">Фильтр внутри активного пространства.</div></div>
    <div class="pop-project__list">
      <button class="pop-project__row" type="button" role="menuitemradio" aria-checked="${state.projectFilter === 'all'}" data-action="select-project-filter" data-project="all">
        <span class="avatar avatar--project">${esc(getWorkspace(state.workspace).short)}</span>
        <span class="pop-project__body"><span class="pop-project__name">Все</span><span class="pop-project__meta">${esc(getWorkspace(state.workspace).name)} · ${projects.length} ${plural(projects.length, 'проект', 'проекта', 'проектов')}</span></span>
        ${state.projectFilter === 'all' ? `<span class="pop-project__check">${icon('check')}</span>` : ''}
      </button>
      ${projects.map(p => `<button class="pop-project__row" type="button" role="menuitemradio" aria-checked="${state.projectFilter === p.key}" data-action="select-project-filter" data-project="${p.key}">
        ${projectAvatar(p.key)}
        <span class="pop-project__body"><span class="pop-project__name">${esc(p.name)}</span><span class="pop-project__meta">${esc(p.repo)}</span></span>
        ${state.projectFilter === p.key ? `<span class="pop-project__check">${icon('check')}</span>` : ''}
      </button>`).join('')}
    </div>
  </div>`;
}

function overflowPopover(route) {
  const it = route.kind === 'intent' ? getIntent(route.intentId) : null;
  if (!it) return '';
  return `${popCatcher()}<div class="popover pop-user" role="menu" aria-label="Действия с интентом">
    <div class="menu">
      <button class="menu__item" type="button" role="menuitem" data-action="copy-link">${icon('link')}Скопировать ссылку</button>
      <a class="menu__item" role="menuitem" href="#/intents/${esc(it.id)}?panel=plan">${icon('layers')}Открыть план</a>
      ${!state.viewer ? `<div class="menu__sep" role="none"></div><button class="menu__item menu__item--danger" type="button" role="menuitem" data-action="open-cancel" data-intent="${esc(it.id)}">${icon('stop')}Отменить интент</button>${it.status === 'accepted' ? `<button class="menu__item menu__item--danger" type="button" role="menuitem" data-action="open-drop" data-intent="${esc(it.id)}">${icon('trash')}Удалить ветку</button>` : ''}` : ''}
    </div>
  </div>`;
}

function tzPopover() {
  const q = state.tzQuery.trim().toLowerCase();
  const list = TIMEZONES.filter(t => t.toLowerCase().includes(q));
  return `${popCatcher()}<div class="popover pop-project pop-tz" role="dialog" aria-label="Часовой пояс">
    <div class="pop-project__head"><div class="label">Часовой пояс</div><div class="caption">Начните вводить город или зону.</div>
      <div style="margin-top:8px"><input class="input" id="tzSearch" type="search" placeholder="Например: Москва или Berlin" value="${esc(state.tzQuery)}" aria-label="Поиск часового пояса" data-tz-search></div>
    </div>
    <div class="pop-project__list" id="tzList" style="max-height:260px;overflow:auto">
      ${list.map(t => `<button class="pop-project__row" type="button" data-action="select-tz" data-tz="${esc(t)}" aria-current="${state.settings.tz === t}"><span class="pop-project__body"><span class="pop-project__name mono" style="font-size:12px">${esc(t)}</span></span>${state.settings.tz === t ? `<span class="pop-project__check">${icon('check')}</span>` : ''}</button>`).join('') || '<div class="palette__empty">Ничего не нашлось.</div>'}
    </div>
  </div>`;
}

/* ---------- Dialog ---------- */
function dialogHTML() {
  if (state.dialog === 'accept') {
    const it = getIntent(state.dialogIntent);
    if (!it) return '';
    return `<div class="overlay-layer overlay-layer--top"><div class="scrim" data-action="close-dialog" aria-hidden="true"></div>
      <div class="dialog dialog--wide" role="dialog" aria-modal="true" aria-labelledby="acceptTitle">
        <h2 class="dialog__title" id="acceptTitle">Принять результат?</h2>
        <p class="dialog__text">Интент «${esc(it.title)}». Эпизод запишется в память проекта, ветка <span class="mono">${esc(it.branch || '—')}</span> останется на раннере. Мерж — отдельным действием.</p>
        <div class="diff-summary" style="margin-bottom:18px"><span>${it.files.length} ${plural(it.files.length, 'файл', 'файла', 'файлов')}</span><span>${it.checks.filter(c => c.status === 'passed').length} из ${it.checks.length} проверок пройдено</span></div>
        <div class="dialog__actions"><button class="btn btn--secondary" type="button" data-action="close-dialog">Не сейчас</button><button class="btn btn--primary" type="button" data-action="accept-confirm" data-intent="${esc(it.id)}">${icon('check')}Принять результат</button></div>
      </div>
    </div>`;
  }
  if (state.dialog === 'delete-workspace') {
    const w = getWorkspace(state.workspace);
    return `<div class="overlay-layer overlay-layer--top"><div class="scrim" data-action="close-dialog" aria-hidden="true"></div>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="deleteWsTitle">
        <h2 class="dialog__title" id="deleteWsTitle">Архивировать пространство?</h2>
        <p class="dialog__text">«${esc(w.name)}» станет только для чтения. Интенты остановятся, проекты и раннеры останутся. Вернуть пространство можно в течение 30 дней.</p>
        <div class="dialog__actions"><button class="btn btn--secondary" type="button" data-action="close-dialog">Оставить</button><button class="btn btn--danger" type="button" data-action="delete-workspace-confirm">Архивировать</button></div>
      </div>
    </div>`;
  }
  if (state.dialog === 'drop') {
    const it = getIntent(state.dialogIntent);
    if (!it) return '';
    return `<div class="overlay-layer overlay-layer--top"><div class="scrim" data-action="close-dialog" aria-hidden="true"></div>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dropTitle">
        <h2 class="dialog__title" id="dropTitle">Удалить ветку?</h2>
        <p class="dialog__text">Ветка <span class="mono">${esc(it.branch || '—')}</span> будет удалена на раннере. История интента и память останутся. Это действие нельзя отменить.</p>
        <div class="dialog__actions"><button class="btn btn--secondary" type="button" data-action="close-dialog">Оставить</button><button class="btn btn--danger" type="button" data-action="drop-confirm" data-intent="${esc(it.id)}">Удалить ветку</button></div>
      </div>
    </div>`;
  }
  if (state.dialog === 'cancel') {
    const it = getIntent(state.dialogIntent);
    if (!it) return '';
    return `<div class="overlay-layer overlay-layer--top"><div class="scrim" data-action="close-dialog" aria-hidden="true"></div>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="cancelTitle">
        <h2 class="dialog__title" id="cancelTitle">Отменить интент?</h2>
        <p class="dialog__text">«${esc(it.title)}» остановится. Ветка <span class="mono">${esc(it.branch || '—')}</span> и код останутся на раннере; вернуть интент в работу можно будет только новым запуском.</p>
        <div class="dialog__actions"><button class="btn btn--secondary" type="button" data-action="close-dialog">Оставить</button><button class="btn btn--danger" type="button" data-action="cancel-confirm" data-intent="${esc(it.id)}">Отменить интент</button></div>
      </div>
    </div>`;
  }
  return '';
}

/* ---------- Sheets ---------- */
function sheetHTML(route) {
  const withScrim = inner => `<div class="overlay-layer"><div class="scrim" data-action="close-sheet" aria-hidden="true"></div>${inner}</div>`;
  if (state.sheet === 'priority') return withScrim(prioritySheet());
  if (state.sheet === 'memory') return withScrim(memorySheet());
  if (state.sheet === 'runner') return withScrim(connectRunnerSheet());
  if (state.sheet === 'details') return withScrim(detailsSheet(route));
  if (state.sheet === 'invite') return withScrim(inviteSheet());
  if (state.sheet === 'agent') return withScrim(agentSheet());
  if (state.sheet === 'member') return withScrim(memberSheet());
  if (state.sheet === 'more') return withScrim(moreSheet());
  return '';
}

function memorySheet() {
  const m = state.memory[state.memoryIndex];
  if (!m) return '';
  const project = getProject(m.project);
  const workspace = getWorkspace(m.workspace);
  return `<aside class="side-sheet" role="dialog" aria-modal="true" aria-labelledby="memoryTitle">
    <div class="side-sheet__head"><h2 class="sheet__title" id="memoryTitle">Почему так</h2><button class="icon-btn" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <div class="side-sheet__body">
      <div class="row" style="gap:6px;flex-wrap:wrap"><span class="tag ${m.type === 'Правило' ? 'tag--memory' : m.type === 'Факт' ? 'tag--info' : ''}">${esc(m.type)}</span>${freshnessBadge(m)}<span class="caption">${esc(m.date)}</span></div>
      <p class="memory-detail__claim">${esc(m.text)}</p>
      <div class="fact-list">
        <div class="fact-row"><span class="fact-row__label">Источник</span><span class="fact-row__value"><a class="health__link" href="${memoryHref(m)}">${esc(m.source)} →</a></span></div>
        <div class="fact-row"><span class="fact-row__label">Проект</span><span class="fact-row__value">${esc(project.name)} · ${esc(workspace.name)}</span></div>
        <div class="fact-row"><span class="fact-row__label">Свежесть</span><span class="fact-row__value">${m.fresh ? 'Проверено на текущем коде' : m.freshness === 'устарело' ? 'Код изменился, нужна перепроверка' : 'Проверки не было'}</span></div>
      </div>
      <section class="panel__section" style="padding-left:0;padding-right:0">
        <h3 class="panel__h3">Основание</h3>
        <p class="caption" style="line-height:1.65">${m.why ? esc(m.why) : m.type === 'Правило' ? 'Правило выведено из принятого интента и повторяется в текущем коде. Если код изменится, свежесть станет «устарело».' : m.type === 'Факт' ? 'Факт подтверждён проверкой на текущем коде. Источник и дата указаны выше; полное содержимое остаётся на раннере.' : 'Решение записано из ответа на вопрос интента. Оно объясняет, почему план и проверки выглядят именно так.'}</p>
      </section>
      <div class="banner banner--info">${icon('info', 'banner__icon')}<div class="banner__body"><div class="banner__title">Что делать с устаревшим</div><div class="banner__text">Откройте источник, перепроверьте утверждение и обновите его новым решением. Память не удаляется молча.</div></div></div>
    </div>
    <div class="side-sheet__foot"><a class="btn btn--secondary" href="${memoryHref(m)}">Открыть источник</a><button class="btn btn--primary" type="button" data-action="close-sheet">Понятно</button></div>
  </aside>`;
}

function connectRunnerSheet() {
  const project = state.connectProject ? getProject(state.connectProject) : null;
  const ws = getWorkspace(state.workspace);
  const command = `intentra daemon register --workspace ${ws.key}${project ? ' --project ' + project.key : ''} --code 7F3K-2Q9M`;
  return `<aside class="side-sheet" role="dialog" aria-modal="true" aria-labelledby="connectTitle">
    <div class="side-sheet__head"><h2 class="sheet__title" id="connectTitle">Подключить раннер${project ? ' · ' + esc(project.name) : ''}</h2><button class="icon-btn" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <div class="side-sheet__body">
      <p class="caption" style="line-height:1.6;margin-bottom:14px">${project ? `Раннер привяжется к проекту ${esc(project.name)}. Один раннер может обслуживать несколько проектов.` : 'Код действует 15 минут и только для вашей машины. Раннер — это компьютер, где лежит код; центр не получает содержимое.'}</p>
      <div class="field"><span class="field__label">Код регистрации</span><div class="row"><code class="mono" style="font-size:20px;letter-spacing:.1em">7F3K-2Q9M</code><button class="btn btn--secondary btn--sm" type="button" data-action="copy" data-copy="7F3K-2Q9M">${icon('copy')}Скопировать</button></div><span class="field__help">Код одноразовый. Не пересылайте его в общий чат.</span></div>
      <div class="field" style="margin-top:18px"><span class="field__label">Команда на машине</span><div class="code-block">${esc(command)}</div><span class="field__help">Нужен доступ к репозиторию проекта. После подключения раннер появится в списке с heartbeat.</span></div>
      <div class="banner banner--info" style="margin-top:18px">${icon('shield', 'banner__icon')}<div class="banner__body"><div class="banner__title">Что уйдёт в центр</div><div class="banner__text">Имя машины, проект, heartbeat, статус задачи и сводка изменённых файлов. Код, логи и ключи остаются на раннере.</div></div></div>
    </div>
    <div class="side-sheet__foot"><button class="btn btn--primary" type="button" data-action="finish-connect">Готово</button><button class="btn btn--ghost" type="button" data-action="copy" data-copy="${esc(command)}">Скопировать команду</button></div>
  </aside>`;
}

function detailsSheet(route) {
  const it = getIntent(route.intentId);
  if (!it) return '';
  return `<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="detailsTitle">
    <div class="sheet__handle" aria-hidden="true"></div>
    <div class="sheet__head"><h2 class="sheet__title" id="detailsTitle">Детали интента</h2><button class="icon-btn sheet__close" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <div class="sheet__body">
      <div class="stack" style="gap:2px">
        <a class="now-link" href="#/intents/${esc(it.id)}?panel=spec">${icon('file')}<span>Спецификация</span><span class="now-link__chev">${icon('chevronRight')}</span></a>
        <a class="now-link" href="#/intents/${esc(it.id)}?panel=plan">${icon('layers')}<span>План</span><span class="now-link__chev">${icon('chevronRight')}</span></a>
        <a class="now-link" href="#/intents/${esc(it.id)}?panel=execution">${icon('play')}<span>Исполнение</span><span class="now-link__chev">${icon('chevronRight')}</span></a>
        <a class="now-link" href="#/intents/${esc(it.id)}?panel=checks">${icon('shield')}<span>Проверки</span><span class="now-link__chev">${icon('chevronRight')}</span></a>
        <a class="now-link" href="#/intents/${esc(it.id)}?panel=acceptance">${icon('checkCircle')}<span>Приёмка</span><span class="now-link__chev">${icon('chevronRight')}</span></a>
      </div>
      <div class="caption" style="margin-top:16px">${esc(it.code)} · ${esc(getWorkspace(it.workspace).name)} · ${esc(intentProjects(it).map(k => getProject(k).name).join(', '))} · ${esc(stageName(it))}</div>
    </div>
    <div class="sheet__foot"><button class="btn btn--secondary btn--block" type="button" data-action="close-sheet">Закрыть</button></div>
  </section>`;
}

function inviteSheet() {
  return `<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="inviteTitle">
    <div class="sheet__handle" aria-hidden="true"></div>
    <div class="sheet__head"><h2 class="sheet__title" id="inviteTitle">Пригласить в пространство</h2><button class="icon-btn sheet__close" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <form data-form="invite">
      <div class="sheet__body">
        <div class="field"><label class="field__label" for="inviteEmail">Почта</label><input class="input" id="inviteEmail" type="email" placeholder="name@example.com" required autocomplete="email"><span class="field__help">Приглашение придёт письмом; самостоятельной регистрации в продукте нет.</span></div>
        <div class="field" style="margin-top:14px"><span class="field__label">Роль</span><div class="segmented" role="group" aria-label="Роль приглашённого">${['Редактор', 'Наблюдатель'].map(r => `<button type="button" data-action="set-invite-role" data-role="${r}" aria-pressed="${state.inviteRole === r}">${r}</button>`).join('')}</div><span class="field__help">Редактор создаёт интенты и отвечает; наблюдатель только смотрит.</span></div>
        <div class="banner banner--info" style="margin-top:16px">${icon('info', 'banner__icon')}<div class="banner__body">Владельцем пространства остаётесь вы. Приглашение не даёт доступа к вашим раннерам.</div></div>
      </div>
      <div class="sheet__foot"><button class="btn btn--ghost" type="button" data-action="close-sheet">Отмена</button><button class="btn btn--primary" type="submit">${icon('mail')}Отправить приглашение</button></div>
    </form>
  </section>`;
}

function agentSheet() {
  const isNew = state.editingAgent === 'new' || state.editingAgent === null || state.editingAgent === undefined;
  const a = isNew ? { name: '', role: '', skills: [], enabled: true, runs: '0 запусков', updated: 'только что' } : (state.agents[state.editingAgent] || { name: '', role: '', skills: [], enabled: true, runs: '0 запусков', updated: 'только что' });
  return `<aside class="side-sheet" role="dialog" aria-modal="true" aria-labelledby="agentTitle">
    <div class="side-sheet__head"><h2 class="sheet__title" id="agentTitle">${isNew ? 'Новый агент' : 'Агент: ' + esc(a.name)}</h2><button class="icon-btn" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <form data-form="agent">
      <div class="side-sheet__body">
        <div class="field"><label class="field__label" for="agentName">Имя</label><input class="input" id="agentName" name="name" value="${esc(a.name)}" required></div>
        <div class="field" style="margin-top:14px"><label class="field__label" for="agentRole">Роль</label><input class="input" id="agentRole" name="role" value="${esc(a.role)}" placeholder="Что делает агент"></div>
        <div class="field" style="margin-top:14px"><label class="field__label" for="agentSkills">Навыки</label><input class="input" id="agentSkills" name="skills" value="${esc(a.skills.join(', '))}" placeholder="контекст, поиск, критерии"><span class="field__help">Через запятую. Навыки общие для проекта.</span></div>
        <div class="setting-row" style="padding-left:0;padding-right:0;margin-top:8px"><div class="setting-row__body"><div class="setting-row__label">Включён</div><div class="setting-row__desc">Выключенный агент не запускается, история остаётся.</div></div><div class="setting-row__control">${switchHTML('agent-form-enabled', a.enabled, 'Агент включён')}</div></div>
      </div>
      <div class="side-sheet__foot"><button class="btn btn--primary" type="submit">Сохранить</button><button class="btn btn--ghost" type="button" data-action="close-sheet">Отмена</button></div>
    </form>
  </aside>`;
}

function memberSheet() {
  const key = state.sheetProject || state.workspace;
  const ws = getWorkspace(key);
  const m = (state.members[key] || [])[state.sheetMember];
  if (!m) return '';
  return `<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="memberTitle">
    <div class="sheet__handle" aria-hidden="true"></div>
    <div class="sheet__head"><h2 class="sheet__title" id="memberTitle">${esc(m.name)}</h2><button class="icon-btn sheet__close" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <div class="sheet__body">
      <div class="row" style="margin-bottom:16px">${avatar(m.name, 'avatar--lg')}<div><div class="setting-row__label">${esc(m.name)}</div><div class="caption mono">${esc(m.login)} · ${esc(ws.name)}</div></div></div>
      <div class="field"><span class="field__label">Роль</span><div class="segmented" role="group" aria-label="Роль участника">${['Владелец', 'Редактор', 'Наблюдатель'].map(r => `<button type="button" data-action="set-member-role-draft" data-role="${r}" aria-pressed="${state.memberRoleDraft === r}">${r}</button>`).join('')}</div></div>
      <p class="caption" style="margin-top:10px">Роль меняет доступ к действиям проекта. Управление пользователями — в Pocket ID.</p>
    </div>
    <div class="sheet__foot"><button class="btn btn--secondary" type="button" data-action="save-member-role" data-project="${esc(ws.key)}" data-member="${state.sheetMember}">Сохранить роль</button><button class="btn btn--danger-link" type="button" data-action="remove-member" data-project="${esc(ws.key)}" data-member="${state.sheetMember}">Удалить из пространства</button></div>
  </section>`;
}

function moreSheet() {
  const unread = unseenAttention().length;
  return `<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="moreTitle">
    <div class="sheet__handle" aria-hidden="true"></div>
    <div class="sheet__head"><h2 class="sheet__title" id="moreTitle">Ещё</h2><button class="icon-btn sheet__close" type="button" data-action="close-sheet" aria-label="Закрыть" style="margin-left:auto">${icon('close')}</button></div>
    <div class="sheet__body">
      <div class="more-section-label">Разделы</div>
      <div class="more-grid">
        <a class="more-item" href="#/projects">${icon('projects')}Проекты</a>
        <a class="more-item" href="#/notifications">${icon('inbox')}Журнал${unread ? `<span class="badge-count">${unread}</span>` : ''}</a>
        <a class="more-item" href="#/settings">${icon('settings')}Настройки</a>
        <a class="more-item" href="#/agents">${icon('agents')}Агенты</a>
        <a class="more-item" href="#/settings/notifications">${icon('bell')}Уведомления</a>
        <a class="more-item" href="#/cli">${icon('terminal')}CLI</a>
        <button class="more-item" type="button" data-action="open-palette">${icon('search')}Поиск</button>
        <button class="more-item" type="button" data-action="install-pwa">${icon('download')}Установить</button>
      </div>
      <div class="more-section-label">Пространство «${esc(getWorkspace(state.workspace).name)}»</div>
      <div class="more-grid">
        <a class="more-item" href="#/workspace">${icon('users')}Участники</a>
        <a class="more-item" href="#/runners">${icon('runners')}Раннеры</a>
        <a class="more-item" href="#/projects">${icon('projects')}${getWorkspace(state.workspace).projects.length} ${plural(getWorkspace(state.workspace).projects.length, 'проект', 'проекта', 'проектов')}</a>
      </div>
      <div class="more-section-label">Тема</div>
      <div class="more-theme"><div class="segmented" role="group" aria-label="Тема">
        <button type="button" data-action="set-theme" data-theme="dark" aria-pressed="${state.theme === 'dark'}">Тёмная</button>
        <button type="button" data-action="set-theme" data-theme="light" aria-pressed="${state.theme === 'light'}">Светлая</button>
        <button type="button" data-action="set-theme" data-theme="system" aria-pressed="${state.settings.theme === 'system'}">Системная</button>
      </div></div>
    </div>
    <div class="sheet__foot"><button class="btn btn--ghost" type="button" data-action="toggle-viewer">${icon('eye')}${state.viewer ? 'Выйти из наблюдателя' : 'Режим наблюдателя'}</button><button class="btn btn--ghost" type="button" data-action="logout">${icon('logout')}Выйти</button></div>
  </section>`;
}

/* ---------- Command palette ---------- */
function paletteItems() {
  const items = [
    { group: 'Действия', icon: 'plus', label: 'Новый интент', meta: 'создать', action: 'palette-new' },
    { group: 'Действия', icon: state.theme === 'dark' ? 'sun' : 'moon', label: 'Переключить тему', meta: state.theme === 'dark' ? 'светлая' : 'тёмная', action: 'toggle-theme' },
    { group: 'Действия', icon: 'bell', label: 'Открыть уведомления', meta: 'колокол', action: 'palette-bell' },
    { group: 'Перейти', icon: 'work', label: 'Работа', meta: 'Work · ' + getWorkspace(state.workspace).name, href: '#/work?workspace=' + state.workspace },
    { group: 'Перейти', icon: 'projects', label: 'Проекты', meta: 'Projects · ' + getWorkspace(state.workspace).name, href: '#/projects?workspace=' + state.workspace },
    { group: 'Перейти', icon: 'runners', label: 'Раннеры', meta: 'Runners · ' + getWorkspace(state.workspace).name, href: '#/runners?workspace=' + state.workspace },
    { group: 'Перейти', icon: 'memory', label: 'Память', meta: 'Memory · ' + getWorkspace(state.workspace).name, href: '#/memory?workspace=' + state.workspace },
    { group: 'Перейти', icon: 'inbox', label: 'Журнал', meta: 'Journal · ' + getWorkspace(state.workspace).name, href: '#/notifications?workspace=' + state.workspace },
    { group: 'Перейти', icon: 'layers', label: 'Пространство', meta: 'Workspace settings', href: '#/workspace?workspace=' + state.workspace },
    { group: 'Перейти', icon: 'settings', label: 'Настройки', meta: 'Settings', href: '#/settings' },
    { group: 'Перейти', icon: 'settings', label: 'Уведомления', meta: 'Settings / notifications', href: '#/settings/notifications' },
    { group: 'Перейти', icon: 'agents', label: 'Агенты', meta: 'Agents', href: '#/agents' },
    { group: 'Перейти', icon: 'terminal', label: 'CLI', meta: 'Терминал', href: '#/cli' }
  ];
  WORKSPACES.forEach(w => items.push({ group: 'Пространства', icon: 'layers', label: w.name, meta: `${w.projects.length} проекта · ${w.role}`, href: '#/work?workspace=' + w.key }));
  workspaceProjects().forEach(p => items.push({ group: 'Проекты', icon: 'projects', label: p.name, meta: p.repo, href: '#/projects/' + p.key }));
  workspaceIntents().forEach(it => items.push({ group: 'Интенты', icon: 'work', label: it.title, meta: `${it.code} · ${intentProjects(it).map(k => getProject(k).name).join(', ')}`, href: '#/intents/' + it.id }));
  return items;
}
function filteredPalette() {
  const q = state.paletteQuery.trim().toLowerCase();
  return paletteItems().filter(i => !q || [i.label, i.meta, i.group].join(' ').toLowerCase().includes(q)).slice(0, 40);
}
function paletteHTML() {
  const items = filteredPalette();
  return `<div class="overlay-layer overlay-layer--top">
    <div class="scrim" data-action="close-palette" aria-hidden="true"></div>
    <div class="palette-wrap">
      <div class="palette" role="dialog" aria-modal="true" aria-label="Командная палитра">
        <div class="palette__input-row">${icon('search')}<label class="sr-only" for="paletteInput">Поиск или команда</label><input class="palette__input" id="paletteInput" type="text" placeholder="Найти интент, проект или действие" value="${esc(state.paletteQuery)}" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="paletteResults" aria-activedescendant="${items.length ? 'palette-item-0' : ''}"><span class="kbd">Esc</span></div>
        <div class="palette__results" id="paletteResults" role="listbox" aria-label="Результаты">${paletteResultsHTML(items)}</div>
        <div class="palette__foot"><span><kbd>↑</kbd><kbd>↓</kbd> двигаться</span><span><kbd>↵</kbd> открыть</span><span><kbd>Esc</kbd> закрыть</span><span style="margin-left:auto">${items.length} ${plural(items.length, 'результат', 'результата', 'результатов')}</span></div>
      </div>
    </div>
  </div>`;
}
function paletteResultsHTML(items = filteredPalette()) {
  if (!items.length) return `<div class="palette__empty"><strong>Ничего не нашлось.</strong>Попробуйте название интента, проекта или действие.</div>`;
  let idx = 0;
  const groups = [];
  items.forEach(it => {
    const i = idx++;
    let g = groups.find(x => x.name === it.group);
    if (!g) { g = { name: it.group, rows: [] }; groups.push(g); }
    g.rows.push({ ...it, index: i });
  });
  return groups.map(g => `<div class="palette__group">${esc(g.name)}</div>${g.rows.map(it => {
    const attrs = it.href ? `href="${it.href}"` : `type="button" data-action="palette-act" data-act="${it.action}"`;
    const tag = it.href ? 'a' : 'button';
    return `<${tag} class="palette__row" id="palette-item-${it.index}" data-palette-item data-index="${it.index}" role="option" aria-selected="${it.index === state.paletteIndex}" ${attrs}>${icon(it.icon)}<span class="palette__label">${esc(it.label)}</span><span class="palette__meta">${esc(it.meta || '')}</span></${tag}>`;
  }).join('')}`).join('');
}
function renderPaletteResults() {
  const box = document.getElementById('paletteResults');
  if (!box) return;
  box.innerHTML = paletteResultsHTML();
}
function paletteMove(dir) {
  const items = filteredPalette();
  if (!items.length) return;
  state.paletteIndex = (state.paletteIndex + dir + items.length) % items.length;
  renderPaletteResults();
  const active = document.querySelector('.palette__row[aria-selected="true"]');
  if (active) active.scrollIntoView({ block: 'nearest' });
  const input = document.getElementById('paletteInput');
  if (input) input.setAttribute('aria-activedescendant', 'palette-item-' + state.paletteIndex);
}
function paletteActivate() {
  const items = filteredPalette();
  const item = items[state.paletteIndex];
  if (!item) return;
  state.palette = false;
  if (item.href) navigate(item.href); else doAction(item.action, { dataset: {} });
  render();
}

/* __OVERLAYS_END__ */


/* ---------- Events ---------- */
function onClick(e) {
  const disabledLink = e.target.closest('a[aria-disabled="true"]');
  if (disabledLink) { e.preventDefault(); toast('Ждёт сети', 'Действие станет доступно после восстановления связи.'); return; }

  const notification = e.target.closest('[data-notification]');
  if (notification) {
    e.preventDefault();
    const id = notification.dataset.notification;
    const href = notification.getAttribute('href');
    markNotificationSeen(id);
    if (href && location.hash !== href) location.hash = href; else render();
    return;
  }

  const paletteItem = e.target.closest('[data-palette-item]');
  if (paletteItem) {
    e.preventDefault();
    const items = filteredPalette();
    const item = items[Number(paletteItem.dataset.index)];
    state.palette = false;
    if (!item) { render(); return; }
    if (item.href) { navigate(item.href); render(); }
    else { doAction(item.action, { dataset: {} }); }
    return;
  }

  const anchor = e.target.closest('a[href^="#/"]');
  if (anchor) {
    if (state.pop) state.pop = null;
    if (state.palette) state.palette = false;
    closeChromeMenus();
    if (!anchor.dataset.action) {
      e.preventDefault();
      navigate(anchor.getAttribute('href'));
      return;
    }
    if (location.hash === anchor.getAttribute('href')) render();
  }

  const target = e.target.closest('[data-action]');
  if (!target) return;
  if (target.tagName === 'BUTTON' && target.type === 'submit') return;
  if (target.tagName === 'A' && !target.dataset.action) return;
  const action = target.dataset.action;
  if (!action) return;
  e.preventDefault();
  doAction(action, target);
}

function doAction(action, el) {
  const intentId = el.dataset.intent || (parseRoute().path.split('/')[2] || '');
  switch (action) {
    /* chrome */
    case 'set-frame':
      state.frame = el.dataset.frame;
      closeChromeMenus();
      applyFrame(); render();
      announce('Кадр: ' + (state.frame === 'desktop' ? '1440' : state.frame === 'tablet' ? '1024' : '390'));
      break;
    case 'toggle-theme': setTheme(state.theme === 'dark' ? 'light' : 'dark'); closeChromeMenus(); break;
    case 'scenario':
      state.scenario = el.dataset.scenario;
      state.workFilter = 'all'; state.workSearch = '';
      closeChromeMenus();
      if (classify(parseRoute().path).kind !== 'work') navigate('/work'); else render();
      break;
    case 'demo-intent':
      state.viewer = false; state.role = 'owner'; state.scenario = 'normal';
      closeChromeMenus();
      navigate('/intents/' + el.dataset.intent);
      setTimeout(() => { const it = getIntent(el.dataset.intent); if (it) toast('Демо: ' + it.title, 'Открыт экран интента'); }, 180);
      break;
    case 'viewer-demo':
      state.viewer = true; state.role = 'viewer'; state.scenario = 'normal';
      closeChromeMenus();
      navigate('/intents/i-markdown');
      break;
    case 'demo-panel': {
      closeChromeMenus();
      const panel = el.dataset.panel;
      if (panel === 'acceptance') {
        navigate('/intents/i-release?panel=acceptance');
        break;
      }
      const markdownDemo = getIntent('i-markdown');
      if (markdownDemo) {
        markdownDemo.scopeConfirmed = true;
        if (!markdownDemo.projects || !markdownDemo.projects.length) markdownDemo.projects = ['backend', 'api', 'web'];
        if (!markdownDemo.activeProject) markdownDemo.activeProject = 'backend';
        markdownDemo.what = 'Состав проектов подтверждён. План распределён; осталось ответить на вопросы.';
        markdownDemo.next = 'Ответить на вопросы и передать задачи в работу.';
      }
      navigate('/intents/i-markdown?panel=' + panel + (el.dataset.task ? '&task=' + el.dataset.task : ''));
      const panelLabel = { spec: 'Спецификация', plan: 'План', execution: 'Исполнение', checks: 'Проверки', acceptance: 'Приёмка' }[panel] || panel;
      setTimeout(() => toast('Демо: панель «' + panelLabel + '»', 'Открыта поверх интента'), 180);
      break;
    }

    /* overlays */
    case 'open-palette':
      state.palette = true; state.paletteQuery = ''; state.paletteIndex = 0; state.pop = null; state.sheet = null;
      render();
      break;
    case 'close-palette':
      state.palette = false; render();
      break;
    case 'palette-act':
      state.palette = false;
      if (el.dataset.act === 'palette-new') { navigate('/work'); setTimeout(() => document.getElementById('createText')?.focus(), 80); }
      else if (el.dataset.act === 'palette-bell') { state.pop = 'bell'; render(); }
      else doAction(el.dataset.act, el);
      render();
      break;
    case 'open-bell': state.pop = state.pop === 'bell' ? null : 'bell'; state.palette = false; render(); break;
    case 'open-user': state.pop = state.pop === 'user' ? null : 'user'; state.palette = false; render(); break;
    case 'open-workspace': state.pop = state.pop === 'workspace' ? null : 'workspace'; state.palette = false; state.sheet = null; render(); break;
    case 'open-scope': state.pop = state.pop === 'scope' ? null : 'scope'; state.palette = false; state.sheet = null; render(); break;
    case 'open-project-filter': state.pop = state.pop === 'project-filter' ? null : 'project-filter'; state.palette = false; state.sheet = null; render(); break;
    case 'open-more': state.sheet = 'more'; state.pop = null; render(); break;
    case 'open-overflow': state.pop = state.pop === 'overflow' ? null : 'overflow'; render(); break;
    case 'close-pop': state.pop = null; render(); break;
    case 'close-dialog': state.dialog = null; render(); break;
    case 'close-sheet': state.sheet = null; render(); break;
    case 'open-details': state.sheet = 'details'; state.sheetIntent = intentId; render(); break;
    case 'open-connect': state.sheet = 'runner'; state.connectProject = el.dataset.project || null; render(); break;
    case 'finish-connect': {
      const key = state.connectProject;
      if (key && !state.runnerData.some(r => r.project === key)) {
        const p = getProject(key);
        state.runnerData.push({ id: key + '-runner', name: key + '-runner', owner: 'Антон Соколов', workspace: state.workspace, project: key, os: 'macOS 15.2 · arm64', status: 'idle', slots: 2, reserved: 1, busy: 0, paused: false, heartbeat: 'только что', job: null, branch: null, uptime: '0 мин' });
        const item = activeAttention().find(i => i.kind === 'missing-runner' && i.projectKey === key);
        if (item) notificationArchiveUpsert(item, 'решено');
        state.sheet = null; state.connectProject = null; render();
        toast('Раннер подключён', 'Проект ' + p.name + ' готов принимать задачи.');
      } else {
        state.sheet = null; state.connectProject = null; render();
      }
      break;
    }
    case 'open-invite': state.sheet = 'invite'; state.inviteRole = 'Редактор'; render(); break;
    case 'set-invite-role': state.inviteRole = el.dataset.role; render(); break;
    case 'set-member-role-draft': state.memberRoleDraft = el.dataset.role; render(); break;
    case 'set-setting': state.settings[el.dataset.key] = el.dataset.value; render(); break;
    case 'set-workspace-reserved': getWorkspace(state.workspace).reserved = Number(el.dataset.value) / 100; render(); break;
    case 'new-agent': state.editingAgent = 'new'; state.agentDraftEnabled = true; state.sheet = 'agent'; render(); break;
    case 'edit-agent': state.editingAgent = Number(el.dataset.agent); state.agentDraftEnabled = state.agents[state.editingAgent].enabled; state.sheet = 'agent'; render(); break;
    case 'member-menu': {
      state.sheetProject = el.dataset.project; state.sheetMember = Number(el.dataset.member);
      const member = (state.members[el.dataset.project] || [])[Number(el.dataset.member)];
      state.memberRoleDraft = member ? member.role : 'Редактор';
      state.sheet = 'member'; render(); break;
    }
    case 'open-tz': state.pop = 'tz'; state.tzQuery = ''; render(); setTimeout(() => document.getElementById('tzSearch')?.focus(), 30); break;
    case 'select-tz':
      state.settings.tz = el.dataset.tz; state.pop = null; render();
      toast('Часовой пояс: ' + el.dataset.tz);
      break;
    case 'select-workspace': {
      const w = getWorkspace(el.dataset.workspace);
      if (w.key === state.workspace) { state.pop = null; render(); break; }
      state.workspace = w.key;
      state.project = w.projects[0];
      state.projectFilter = 'all';
      state.createScope = 'auto';
      state.pop = null;
      const current = classify(parseRoute().path);
      const keep = ['work', 'projects', 'runners', 'memory', 'notifications', 'workspace'].includes(current.kind);
      const base = keep ? current.path : '/work';
      state.animateNext = 'workspace';
      navigate(base + '?workspace=' + w.key);
      setTimeout(() => focusWorkspaceTrigger(), 230);
      toast('Пространство: ' + w.name);
      announce('Активное пространство: ' + w.name);
      break;
    }
    case 'select-scope':
      state.createScope = el.dataset.scope;
      state.pop = null;
      render();
      break;
    case 'select-project-filter':
      state.projectFilter = el.dataset.project;
      state.pop = null;
      syncWorkUrl();
      render();
      break;
    case 'refresh-memory':
      render();
      toast('Свежесть проверена', 'Все утверждения сверены с текущим кодом.');
      break;
    case 'open-memory':
      state.memoryIndex = Number(el.dataset.memoryIndex); state.sheet = 'memory'; render(); break;
    case 'open-agent-new':
      state.editingAgent = 'new'; state.sheet = 'agent'; render(); break;
    case 'open-project-create':
      navigate('/projects/new');
      break;
    case 'set-journal-filter':
      state.journalFilter = el.dataset.filter; render(); break;
    case 'set-projects-filter':
      state.projectsFilter = el.dataset.filter; render(); break;
    case 'set-project-runner-policy':
      state.projectRunnerPolicy = el.dataset.value;
      render();
      break;
    case 'save-workspace': {
      if (!canManageWorkspace()) return;
      const w = getWorkspace(state.workspace);
      const name = $('#wsName')?.value?.trim();
      const description = $('#wsDescription')?.value?.trim();
      if (name) w.name = name;
      if (description) w.description = description;
      render();
      toast('Пространство сохранено', 'Название и описание обновлены.');
      break;
    }
    case 'set-workspace-policy':
      if (!canManageWorkspace()) return;
      getWorkspace(state.workspace).runnerPolicy = el.dataset.value;
      render();
      break;
    case 'open-drop':
      state.dialog = 'drop'; state.dialogIntent = intentId; render(); break;
    case 'drop-confirm': {
      const it = getIntent(el.dataset.intent); if (!it) return;
      it.branch = null; state.dialog = null; render();
      toast('Ветка удалена', 'История интента и память сохранены.');
      break;
    }
    case 'open-delete-workspace':
      if (!canManageWorkspace()) return;
      state.dialog = 'delete-workspace'; render(); break;
    case 'delete-workspace-confirm':
      state.dialog = null; render();
      toast('В демо пространство не архивируется', 'Действие показано, данные сохранены.');
      break;
    case 'request-access':
      toast('Запрос отправлен', 'Владелец пространства увидит его в участниках.');
      break;
    case 'set-state':
      state.surfaceStateOverride = el.dataset.state === 'normal' ? null : el.dataset.state;
      render();
      break;
    case 'set-role':
      state.role = el.dataset.role;
      state.viewer = ['viewer', 'nonmember'].includes(state.role);
      state.pop = null; state.sheet = null; state.palette = false;
      render();
      toast('Роль: ' + roleLabel(), state.role === 'nonmember' ? 'Доступ к пространству закрыт.' : 'Интерфейс показывает права этой роли.');
      break;
    case 'toggle-viewer':
      state.role = state.viewer ? 'owner' : 'viewer';
      state.viewer = !state.viewer; state.pop = null; state.sheet = null;
      render();
      toast(state.viewer ? 'Режим наблюдателя включён' : 'Режим наблюдателя выключен', state.viewer ? 'Действия скрыты, объяснение осталось.' : 'Снова доступны ответы и создание.');
      announce(state.viewer ? 'Режим наблюдателя включён' : 'Режим наблюдателя выключен');
      break;
    case 'logout':
      state.viewer = false; state.pop = null; state.sheet = null; state.palette = false;
      navigate('/login');
      break;
    case 'demo-login':
      navigate('/work');
      toast('Вы вошли как Антон Соколов', 'В демо это сразу открывает «Работу».');
      break;

    /* work */
    case 'focus-create':
      if (state.scenario === 'offline') { toast('Ждёт сети', 'Черновик сохранён; создание станет доступно после связи.'); break; }
      if (classify(parseRoute().path).kind !== 'work') { navigate('/work'); setTimeout(() => document.getElementById('createText')?.focus(), 80); }
      else { document.getElementById('createText')?.focus(); }
      break;
    case 'create-intent': createIntent(); break;
    case 'set-filter':
      state.workFilter = el.dataset.filter;
      render();
      break;
    case 'refresh-work':
    case 'retry-load':
      state.scenario = 'normal'; render(); toast('Данные обновлены', 'Последние статусы на 14:26.'); announce('Данные обновлены.');
      break;
    case 'focus-questions': focusQuestions(); break;
    case 'retry': retryIntent(getIntent(intentId)); break;
    case 'pause': pauseIntent(getIntent(intentId)); break;
    case 'resume': resumeIntent(getIntent(intentId)); break;
    case 'start': startIntent(getIntent(intentId)); break;
    case 'open-priority':
      openPriority(el, 'intent', el.dataset.intent || '');
      break;
    case 'open-create-priority':
      openPriority(el, 'create');
      break;
    case 'set-create-priority':
      state.createPriority = el.dataset.priority;
      state.pop = null; state.sheet = null; render();
      announce('Приоритет: ' + priorityWord(state.createPriority));
      setTimeout(focusPriorityTrigger, 30);
      break;
    case 'toggle-attention':
      state.attentionOpen = !state.attentionOpen;
      render();
      break;
    case 'set-priority': {
      const it = getIntent(intentId); if (!it || state.viewer) return;
      it.priority = el.dataset.priority;
      state.pop = null; state.sheet = null; render();
      announce('Приоритет: ' + priorityWord(it.priority));
      setTimeout(focusPriorityTrigger, 30);
      break;
    }
    case 'send-message': submitComposer(intentId); break;
    case 'open-accept':
      state.dialog = 'accept'; state.dialogIntent = intentId; state.pop = null; render();
      break;
    case 'accept-confirm':
      acceptIntent(getIntent(intentId));
      break;
    case 'open-cancel':
      state.dialog = 'cancel'; state.dialogIntent = intentId; state.pop = null; render();
      break;
    case 'cancel-confirm':
      cancelIntent(getIntent(intentId));
      break;
    case 'open-panel':
      if (intentId) navigate('/intents/' + intentId + '?panel=' + el.dataset.panel);
      break;
    case 'close-panel': {
      const id = parseRoute().path.split('/')[2] || '';
      navigate('/intents/' + id);
      break;
    }
    case 'copy':
      copyText(el.dataset.copy || '');
      break;
    case 'copy-link':
      copyText(location.href); state.pop = null; render();
      break;

    /* projects and runners */
    case 'save-project': saveProject(el.dataset.project); break;
    case 'pause-runner': toggleRunner(el.dataset.runner); break;
    case 'resume-runner': toggleRunner(el.dataset.runner); break;
    case 'save-member-role': saveMemberRole(el.dataset.project, Number(el.dataset.member)); break;
    case 'remove-member': removeMember(el.dataset.project, Number(el.dataset.member)); break;
    case 'toast-close':
      state.toasts = state.toasts.filter(t => String(t.id) !== String(el.dataset.id));
      renderToasts();
      break;

    /* settings */
    case 'set-theme': setTheme(el.dataset.theme); break;
    case 'toggle-switch': handleSwitch(el); break;
    case 'check-push':
      state.settings.pushPermission = 'granted';
      render(); toast('Разрешение: выдано', 'Push приходит только для решений.');
      break;
    case 'install-pwa':
      toast('Установка — из меню браузера', 'Chrome: «Установить приложение». В макете установка не запускается.');
      break;
    case 'pocket-id':
      toast('Профиль — в Pocket ID', 'Имя, аватар и вход управляются там; в продукте эти поля не редактируются.');
      break;
    case 'remove-device':
      toast('Устройство удалено', 'Push на него больше не приходит. In-app остаётся.');
      break;

    /* journal and memory */
    case 'set-memory-filter': state.memoryFilter = el.dataset.filter; render(); break;
    default:
      break;
  }
}

function closeChromeMenus() {
  const menu = document.getElementById('demoMenu');
  if (menu) menu.removeAttribute('open');
}

function onChange(e) {
  const t = e.target;
  if (t.matches('input[type="radio"][data-q]')) {
    const id = t.dataset.intent;
    state.answers[id] = state.answers[id] || {};
    state.answers[id][t.dataset.q] = t.value;
    updateAnswerUI(id);
    return;
  }
  if (t.matches('[data-project-filter]')) {
    state.projectFilter = t.value;
    render();
    return;
  }
  if (t.matches('[data-create-project]')) { state.createProject = t.value; return; }
  if (t.matches('[data-create-priority]')) { state.createPriority = t.value; return; }
  if (t.matches('[data-memory-filter]')) { state.memoryFilter = t.value; render(); return; }
  if (t.matches('[data-member-role]')) {
    const p = t.dataset.project; const i = Number(t.dataset.member);
    if (state.members[p] && state.members[p][i]) {
      state.members[p][i].role = t.value;
      toast('Роль изменена', state.members[p][i].name + ': ' + t.value);
      render();
    }
    return;
  }
  if (t.matches('[data-setting]')) {
    state.settings[t.dataset.setting] = t.value;
    if (t.dataset.setting === 'lang') toast(t.value === 'en' ? 'English — зеркальный режим' : 'Язык: русский', 'В макете переведён только русский интерфейс.');
    return;
  }
}

function onInput(e) {
  const t = e.target;
  if (t.matches('[data-create-text]')) { state.createText = t.value; if (state.createError) { state.createError = null; } return; }
  if (t.matches('[data-composer]')) { state.composer[t.dataset.composer] = t.value; return; }
  if (t.id === 'workSearch') { state.workSearch = t.value; applyWorkFilterDom(); return; }
  if (t.matches('[data-answer-text]')) {
    const id = t.dataset.intent;
    state.answerTexts[id] = state.answerTexts[id] || {};
    state.answerTexts[id][t.dataset.q] = t.value;
    updateAnswerUI(id);
    return;
  }
  if (t.matches('[data-project-search]')) {
    const q = t.value.trim().toLowerCase();
    $$('[data-project-row]').forEach(row => { row.hidden = !row.dataset.search.toLowerCase().includes(q); });
    return;
  }
  if (t.matches('[data-memory-search]')) { state.memoryQuery = t.value; applyMemoryFilterDom(); return; }
  if (t.id === 'paletteInput') {
    state.paletteQuery = t.value; state.paletteIndex = 0; renderPaletteResults();
    t.setAttribute('aria-activedescendant', filteredPalette().length ? 'palette-item-0' : '');
    return;
  }
  if (t.matches('[data-tz-search]')) {
    state.tzQuery = t.value;
    const q = t.value.trim().toLowerCase();
    $$('#tzList [data-tz]').forEach(row => { row.hidden = !row.dataset.tz.toLowerCase().includes(q); });
    return;
  }
}

function onSubmit(e) {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  if (kind === 'create') createIntent();
  else if (kind === 'answers') submitAnswers(getIntent(form.dataset.intent));
  else if (kind === 'message') submitComposer(form.dataset.intent);
  else if (kind === 'project-new') {
    const name = form.querySelector('#projectName')?.value.trim() || '';
    const key = (form.querySelector('#projectKey')?.value.trim() || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const repo = form.querySelector('#projectRepo')?.value.trim() || '';
    const branch = form.querySelector('#projectBranch')?.value.trim() || 'main';
    const description = form.querySelector('#projectDescription')?.value.trim() || 'Новый проект.';
    if (!name || !key || !repo) { toast('Заполните обязательные поля', 'Название, ключ и репозиторий.'); return; }
    if (PROJECTS.some(p => p.key === key)) { toast('Ключ занят', 'Выберите другой ключ проекта.'); return; }
    const project = { key, name, short: key.slice(0, 3).toUpperCase(), workspace: state.workspace, role: roleLabel(), description, repo, branch, updated: 'только что', joined: 'только что' };
    PROJECTS.push(project);
    getWorkspace(state.workspace).projects.push(key);
    state.sheet = null; state.dialog = null;
    navigate('/projects/' + key);
    toast('Проект создан', 'Подключите раннер, чтобы принимать задачи.');
  }
  else if (kind === 'register') {
    const email = form.querySelector('#registerEmail')?.value || '';
    toast('Pocket ID откроется', email ? 'Подтвердите вход на устройстве для ' + email : 'Подтвердите вход на устройстве.');
  }
  else if (kind === 'invite') {
    const email = form.querySelector('#inviteEmail')?.value || '';
    state.sheet = null; render();
    toast('Приглашение отправлено', email ? 'На ' + email + ' придёт письмо. Роль: ' + state.inviteRole + '.' : 'Проверьте почту.');
  } else if (kind === 'agent') saveAgent(form);
}

function onKeydown(e) {
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = ['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    state.palette = !state.palette; state.paletteQuery = ''; state.paletteIndex = 0;
    if (state.palette) state.pop = null;
    render();
    return;
  }
  if (state.pop === 'priority' || state.sheet === 'priority') {
    if (e.key === 'Escape') { e.preventDefault(); closePriority(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const opts = [...document.querySelectorAll('.pop-priority .priority-option, .priority-sheet .priority-option')];
      if (opts.length) {
        e.preventDefault();
        const at = opts.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? (at + 1 + opts.length) % opts.length : (at - 1 + opts.length) % opts.length;
        opts[next].focus({ preventScroll: true });
      }
      return;
    }
  }
  if (e.key === 'Escape') {
    if (state.palette) { state.palette = false; render(); return; }
    if (state.pop) { state.pop = null; render(); return; }
    if (state.dialog) { state.dialog = null; render(); return; }
    if (state.sheet) { state.sheet = null; render(); return; }
    if (state.panel) { const id = parseRoute().path.split('/')[2] || ''; navigate('/intents/' + id); return; }
  }
  if (state.palette) {
    if (e.key === 'ArrowDown') { e.preventDefault(); paletteMove(1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); paletteMove(-1); return; }
    if (e.key === 'Enter') { e.preventDefault(); paletteActivate(); return; }
  }
  if (!typing && e.key === '/') {
    const search = document.getElementById('workSearch') || document.getElementById('memorySearch');
    if (search) { e.preventDefault(); search.focus(); }
    return;
  }
  if (e.target.matches('[data-composer]') && e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    e.target.closest('form')?.requestSubmit();
    return;
  }
  if (e.target.matches('[data-create-text]') && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    document.querySelector('form[data-form="create"]')?.requestSubmit();
    return;
  }
}

/* ---------- Intent mutations ---------- */
function focusQuestions() {
  const card = document.getElementById('questions');
  if (!card) return;
  card.scrollIntoView({ block: 'center' });
  const first = card.querySelector('input:not(:disabled)');
  if (first) first.focus({ preventScroll: true });
  card.classList.add('is-target');
  setTimeout(() => card.classList.remove('is-target'), 1800);
}
function answerComplete(it, draft) {
  const texts = state.answerTexts[it.id] || {};
  return it.questions.every(q => draft[q.id] && (draft[q.id] !== 'own' || (texts[q.id] || '').trim()));
}
function updateAnswerUI(id) {
  const it = getIntent(id); if (!it) return;
  const draft = state.answers[id] || {};
  const count = it.questions.filter(q => draft[q.id] && (draft[q.id] !== 'own' || ((state.answerTexts[id] || {})[q.id] || '').trim())).length;
  const complete = answerComplete(it, draft);
  $$('.js-answer-submit').forEach(btn => { btn.disabled = state.viewer || !complete; });
  $$('.js-answer-progress').forEach(prog => { prog.innerHTML = `Отвечено <strong>${count}</strong> из ${it.questions.length}`; });
  $$('[data-answer-text]').forEach(inp => {
    inp.disabled = state.viewer || draft[inp.dataset.q] !== 'own';
  });
}
function submitAnswers(it) {
  if (!it || state.viewer) return;
  const draft = state.answers[it.id] || {};
  const texts = state.answerTexts[it.id] || {};
  const missing = it.questions.filter(q => !draft[q.id] || (draft[q.id] === 'own' && !(texts[q.id] || '').trim()));
  if (missing.length) { toast('Не все ответы выбраны', `Осталось ${missing.length}. Для своего варианта нужен текст.`); return; }
  const scopeAnswer = draft['q3'];
  let scopeChanged = false;
  if (scopeAnswer === 'scope2') { it.projects = ['backend', 'api']; scopeChanged = true; }
  else if (scopeAnswer === 'scope3') { it.projects = ['backend', 'api', 'web']; scopeChanged = true; }
  else if (scopeAnswer === 'scope4') {
    it.projects = ['backend', 'api', 'web', 'infra'];
    scopeChanged = true;
    if (!it.plan.some(t => t.project === 'infra')) {
      it.plan.push({ id: '#' + (it.plan.length + 1), project: 'infra', title: 'Проверка выкладки и конфигурации', state: 'queued', ac: [], runner: 'studio-mac' });
      it.checks.push({ name: 'deploy', tool: 'compose', project: 'infra', status: 'pending', exit: '—', dur: '—', attempt: '0' });
    }
  }
  it.scopeConfirmed = true;
  if (!intentProjects(it).includes(it.activeProject)) it.activeProject = it.projects[0];
  it.decisions = it.questions.map(q => {
    if (draft[q.id] === 'own') return { q: q.title, a: texts[q.id].trim() };
    const opt = q.options.find(o => o.value === draft[q.id]);
    return { q: q.title, a: draft[q.id] === 'unsure' ? 'Решите сами — запишем допущение' : (opt ? opt.label : draft[q.id]) };
  });
  resolveNotificationForIntent(it.id);
  it.status = 'working'; it.stageIndex = 4; it.progress = 54; it.statusAge = 'только что'; it.updated = 'только что';
  it.runner = 'macbook-antona'; it.branch = 'intentra/markdown-export'; it.activeTask = 1;
  it.job = { name: 'macbook-antona', detail: `Задача 2 из ${it.plan.length}: ${it.activeProject ? getProject(it.activeProject).name : 'backend'} · парсер Markdown`, elapsed: 'только что', project: it.activeProject || 'backend' };
  it.what = `Задача 2 из ${it.plan.length}: ${it.activeProject ? getProject(it.activeProject).name : 'backend'} · парсер Markdown. Работа продолжается после ответов.`;
  it.next = 'Дописать историю статусов, поднять endpoint и передать web на проверку.';
  it.answeredAt = 'сейчас';
  it.messages.push({ who: 'assistant', role: 'Ассистент', when: 'сейчас', text: `Ответы получил. Состав проектов: ${it.projects.map(k => getProject(k).name).join(', ')}. Продолжаю распределённую работу.` });
  it.events.unshift({ t: 'сейчас', text: 'Ответы получены · исполнение продолжается' });
  state.memory.unshift({ type: 'Решение', text: it.decisions.map(d => d.a).join(' · '), date: 'сегодня', freshness: 'свежо', workspace: it.workspace, project: it.projects[0], projects: it.projects.slice(), source: it.code + ' · ответы на вопросы', fresh: true });
  toast('Ответы отправлены', 'Уведомление снято · исполнение продолжается.');
  announce('Ответы отправлены. Уведомление снято. Исполнение продолжается.');
  render();
}
function retryIntent(it) {
  if (!it || state.viewer) return;
  resolveNotificationForIntent(it.id);
  it.status = 'queued'; it.stageIndex = 4; it.statusAge = 'только что'; it.updated = 'только что';
  it.queue = { pos: 2, wait: '≈ 8–15 мин', reason: 'Две задачи впереди' };
  it.failure = null; it.job = null; it.progress = 48;
  it.what = 'Ждёт свободный слот в очереди сборок. Ответы и запуск идут вне очереди.';
  it.next = 'Занять слот и перезапустить проверку с последнего шага.';
  it.events.unshift({ t: 'сейчас', text: 'Повтор поставлен в очередь · позиция 2' });
  toast('Повтор поставлен в очередь', 'Позиция 2 · примерно 8–15 мин. Начнётся с последнего шага.');
  announce('Повтор поставлен в очередь. Уведомление о сбое снято.');
  render();
}
function pauseIntent(it) {
  if (!it || state.viewer) return;
  if (!['working', 'queued'].includes(it.status)) return;
  it.prevStatus = it.status; it.status = 'paused'; it.statusAge = 'только что';
  it.what = 'Пауза вручную. Работа остановлена, прогресс сохранён.';
  it.next = 'Продолжить — задача ' + (it.activeTask + 1) + ' из ' + it.plan.length + '.';
  it.events.unshift({ t: 'сейчас', text: 'Работа поставлена на паузу' });
  toast('Пауза', 'Работа остановлена; прогресс сохранён.');
  announce('Работа поставлена на паузу.');
  render();
}
function resumeIntent(it) {
  if (!it || state.viewer) return;
  if (it.status !== 'paused') return;
  it.status = it.prevStatus === 'queued' ? 'queued' : 'working';
  it.statusAge = 'только что';
  it.what = it.status === 'queued' ? 'Снова в очереди сборок. Ответы и запуск идут вне очереди.' : 'Задача 3 из 5 — поиск по источникам.';
  it.next = 'Продолжить с сохранённого шага.';
  it.events.unshift({ t: 'сейчас', text: 'Работа продолжена' });
  toast('Работа продолжена', 'С сохранённого шага.');
  announce('Работа продолжена.');
  render();
}
function startIntent(it) {
  if (!it || state.viewer) return;
  if (it.status !== 'draft') return;
  it.status = 'working'; it.stageIndex = 3; it.progress = 8; it.statusAge = 'только что';
  it.what = 'План готовится. Исполнение начнётся после плана.';
  it.next = 'Собрать план из 3–4 задач и начать исполнение.';
  it.messages.push({ who: 'assistant', role: 'Ассистент', when: 'сейчас', text: 'Начинаю. Соберу план и вернусь, если понадобится решение.' });
  it.events.unshift({ t: 'сейчас', text: 'Работа запущена' });
  toast('Работа начата', 'План готовится; вопросы придут все сразу.');
  announce('Работа начата.');
  render();
}
function acceptIntent(it) {
  if (!it || state.viewer) return;
  resolveNotificationForIntent(it.id);
  it.status = 'accepted'; it.stageIndex = 6; it.progress = 100; it.statusAge = 'только что'; it.updated = 'только что';
  it.what = 'Принят. Эпизод записан в память проекта.';
  it.next = 'Эпизод записан в память проекта.';
  it.acceptance = it.acceptance.map(ac => ({ ...ac, status: 'passed' }));
  it.events.unshift({ t: 'сейчас', text: 'Принято · эпизод записан в память' });
  state.memory.unshift({ type: 'Эпизод', text: 'Принято: ' + it.title + '.', date: 'сегодня', freshness: 'свежо', workspace: it.workspace, project: it.projects[0], projects: it.projects.slice(), source: it.code + ' · приёмка', fresh: true });
  state.dialog = null;
  toast('Принято', 'Эпизод записан в память проекта.');
  announce('Принято. Эпизод записан в память проекта.');
  render();
}
function cancelIntent(it) {
  if (!it || state.viewer) return;
  resolveNotificationForIntent(it.id);
  it.status = 'cancelled'; it.statusAge = 'только что'; it.updated = 'только что';
  it.what = 'Интент отменён. Работа остановлена, ветка осталась на раннере.';
  it.next = 'Новая работа создаётся отдельным интентом.';
  it.events.unshift({ t: 'сейчас', text: 'Интент отменён' });
  state.dialog = null;
  toast('Интент отменён', 'Работа остановлена; ветка и код остались на раннере.');
  announce('Интент отменён.');
  render();
}
function submitComposer(id) {
  const it = getIntent(id);
  if (!it || state.viewer) return;
  const text = (state.composer[id] || '').trim();
  if (!text) return;
  it.messages.push({ who: 'user', role: 'Антон Соколов', when: 'сейчас', text });
  it.messages.push({ who: 'assistant', role: 'Ассистент', when: 'сейчас', text: 'Принял. Учту это в работе; если появится решение, задам вопрос вместе со следующим.' });
  state.composer[id] = '';
  it.statusAge = 'только что';
  render();
  announce('Сообщение отправлено.');
}
function createIntent() {
  const text = state.createText.trim();
  if (!text) {
    state.createError = 'Опишите, что нужно сделать одной фразой.';
    render();
    requestAnimationFrame(() => document.getElementById('createText')?.focus());
    return;
  }
  if (state.viewer) {
    toast('Наблюдатель не создаёт интенты', 'Попросите редактора или владельца проекта.');
    return;
  }
  const id = 'i-new';
  const title = text.length > 62 ? text.slice(0, 59).trimEnd() + '…' : text;
  const w = getWorkspace(state.workspace);
  const scope = state.createScope === 'auto'
    ? []
    : state.createScope === 'all'
      ? w.projects.slice()
      : [state.createScope];
  const intent = {
    id, code: 'INT-146', title, statement: text, workspace: w.key, projects: scope, scopeConfirmed: state.createScope !== 'auto', project: scope[0] || w.projects[0], activeProject: scope[0] || w.projects[0], author: 'Антон Соколов', created: 'только что', priority: state.createPriority,
    stageIndex: 0, status: 'draft', statusAge: 'только что', updated: 'только что',
    runner: null, branch: null, progress: 0, activeTask: 0,
    next: 'Обсудить рамку и начать работу.',
    what: 'Идёт обсуждение. Ассистент уточнит рамку и задаст все вопросы сразу.',
    job: null, plan: [], checks: [], files: [], acceptance: [], dod: [], specSummary: '', specVersion: '', sha: '',
    questions: [], decisions: null,
    messages: [{ who: 'assistant', role: 'Ассистент', when: 'сейчас', text: 'Принял: «' + text + '». ' + (scope.length ? 'Затрону проекты ' + scope.map(k => getProject(k).name).join(', ') + '.' : 'Определю проекты и вернусь с вопросами.') }],
    events: [{ t: 'сейчас', text: 'Создан из «Работы»' }]
  };
  const existing = getIntent(id);
  if (existing) Object.assign(existing, intent);
  else state.intents.unshift(intent);
  state.createText = ''; state.createError = null; state.scenario = 'normal';
  navigate('/intents/' + id);
  toast('Интент создан', 'Обсуждение начато · ассистент уточнит рамку.');
  announce('Интент создан. Открыт экран интента.');
}
function saveProject(key) {
  const p = getProject(key);
  $$('[data-project-field]').forEach(f => {
    if (f.dataset.projectField === 'name') p.name = f.value;
    if (f.dataset.projectField === 'description') p.description = f.value;
    if (f.dataset.projectField === 'branch') p.branch = f.value;
  });
  toast('Сохранено', 'Настройки проекта обновлены.');
  render();
}
function toggleRunner(id) {
  const r = getRunner(id); if (!r) return;
  r.paused = !r.paused;
  render();
  if (r.paused) toast('Сборки приостановлены', 'Раннер ' + r.name + ' не берёт новые сборки; ответы и запуск идут.');
  else toast('Сборки возобновлены', 'Раннер ' + r.name + ' снова берёт работу.');
}
function saveMemberRole(projectKey, index) {
  const member = (state.members[projectKey] || [])[index];
  if (!member) return;
  member.role = state.memberRoleDraft;
  state.sheet = null; render();
  toast('Роль изменена', member.name + ': ' + member.role);
}
function removeMember(projectKey, index) {
  const member = (state.members[projectKey] || [])[index];
  if (!member) return;
  state.members[projectKey].splice(index, 1);
  state.sheet = null; render();
  toast('Участник удалён', member.name + ' больше не видит проект.');
}
function saveAgent(form) {
  const name = form.querySelector('#agentName')?.value.trim() || 'Без имени';
  const role = form.querySelector('#agentRole')?.value.trim() || 'Роль не задана';
  const skills = (form.querySelector('#agentSkills')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
  if (state.editingAgent === 'new') {
    state.agents.push({ name, role, skills, enabled: state.agentDraftEnabled !== false, updated: 'только что', runs: '0 запусков' });
    toast('Агент добавлен', name + ' доступен в каталоге.');
  } else {
    const a = state.agents[state.editingAgent];
    if (a) { a.name = name; a.role = role; a.skills = skills; a.enabled = state.agentDraftEnabled !== false; a.updated = 'только что'; }
    toast('Агент сохранён', name + ' обновлён.');
  }
  state.sheet = null; state.editingAgent = null; render();
}
function handleSwitch(el) {
  const on = el.getAttribute('aria-checked') !== 'true';
  el.setAttribute('aria-checked', String(on));
  if (el.dataset.event && el.dataset.channel) {
    state.settings.channels[el.dataset.event][el.dataset.channel] = on;
    announce((on ? 'Включено: ' : 'Выключено: ') + el.getAttribute('aria-label'));
    return;
  }
  const id = el.dataset.switch || '';
  if (id === 'motion') {
    state.settings.motion = on;
    document.documentElement.dataset.motion = on ? 'on' : 'off';
    announce(on ? 'Анимация включена' : 'Анимация выключена');
    return;
  }
  if (id === 'quiet') { state.settings.quiet = on; return; }
  if (id === 'agent-form-enabled') { state.agentDraftEnabled = on; return; }
  if (id.startsWith('agent-')) {
    const idx = Number(el.dataset.agentIndex);
    const a = state.agents[idx];
    if (a) {
      a.enabled = on;
      const row = el.closest('.agent-row');
      const tag = row?.querySelector('.agent-row__name .tag');
      if (tag) { tag.textContent = on ? 'включён' : 'выключен'; tag.classList.toggle('tag--accent', on); }
      toast(on ? 'Агент включён' : 'Агент выключен', a.name + (on ? ' снова в работе.' : ' не запускается; история сохранена.'));
    }
    return;
  }
  if (id === 'project-memory') { announce(on ? 'Память проекта включена' : 'Память проекта выключена'); return; }
  if (id === 'project-notify') { announce(on ? 'Уведомления проекта включены' : 'Уведомления проекта выключены'); return; }
}
function copyText(text) {
  if (!text) return;
  const done = () => toast('Скопировано', text.length > 60 ? text.slice(0, 57) + '…' : text);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (err) { toast('Не удалось скопировать', 'Выделите текст вручную.'); }
  ta.remove();
}
function setTheme(value) {
  state.settings.theme = value;
  if (value === 'system') state.theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  else state.theme = value;
  state.pop = null;
  applyTheme(); render();
  announce('Тема: ' + (value === 'system' ? 'системная' : value === 'light' ? 'светлая' : 'тёмная'));
}

/* __EVENTS_END__ */


/* ---------- Render and init ---------- */
const app = document.getElementById('app');

function render() {
  const route = classify(parseRoute().path);
  const params = parseRoute().params;
  state.surfaceState = ['loading', 'empty', 'error', 'offline', 'stale', 'readonly', 'success'].includes(URLQ.get('state') || params.get('state')) ? (URLQ.get('state') || params.get('state')) : state.surfaceStateOverride;
  if (state.surfaceState === 'readonly') { state.role = 'viewer'; state.viewer = true; }
  const workspaceParam = params.get('workspace');
  if (workspaceParam && WORKSPACES.some(w => w.key === workspaceParam)) state.workspace = workspaceParam;
  if (route.kind === 'intent') {
    const it = getIntent(route.intentId);
    if (it) state.workspace = it.workspace;
  }
  if (route.kind === 'project') {
    const p = getProject(route.projectKey);
    if (p) state.workspace = p.workspace;
  }
  if (route.kind === 'work') {
    const projectParam = params.get('project');
    if (projectParam && projectParam !== 'all' && workspaceProjects().some(p => p.key === projectParam)) state.projectFilter = projectParam;
  }
  state.panel = params.get('panel') || (route.taskId ? 'execution' : null);
  state.panelTask = params.get('task') || route.taskId || null;
  const pathKey = route.path + (route.kind === 'work' ? '?ws=' + state.workspace : '');
  const samePath = state.currentKey === pathKey;
  const oldMain = document.querySelector('.main');
  if (oldMain && state.currentKey) state.scrollPositions[state.currentKey] = oldMain.scrollTop;
  const scrollTop = samePath && oldMain ? oldMain.scrollTop : (state.scrollPositions[pathKey] || 0);
  if (state.role === 'nonmember' && !['landing', 'login', 'register', 'auth-error', 'notfound'].includes(route.kind)) {
    app.innerHTML = nonmemberScreen();
    state.initialized = true;
    applyTheme(); applyFrame();
    return;
  }
  if (['login', 'landing', 'register', 'auth-error', 'public-notfound'].includes(route.kind)) {
    app.innerHTML = publicShell(route);
  } else if (route.kind === 'notfound') {
    app.innerHTML = shellContent({ ...route, kind: 'notfound' }, params);
  } else {
    app.innerHTML = shellContent(route, params);
  }
  const main = document.querySelector('.main');
  if (main) main.scrollTop = scrollTop;
  state.currentKey = pathKey;
  state.currentPath = route.path;
  const demoStatus = document.getElementById('demoStatus');
  if (demoStatus) {
    const head = app.querySelector('h1');
    demoStatus.textContent = 'Экран: ' + (head ? head.innerText : (route.title || route.kind)) +
      (state.panel ? ' · панель: ' + state.panel : '') + ' · ' + location.hash;
  }
  if (route.kind === 'work') applyWorkFilterDom();
  if (state.palette) {
    const pi = document.getElementById('paletteInput');
    if (pi) pi.focus({ preventScroll: true });
  } else if (state.panel && state.lastPanel !== state.panel && state.initialized) {
    const close = document.querySelector('.panel__close');
    if (close && !params.get('q')) close.focus({ preventScroll: true });
  }
  if (state.focusSel) {
    const target = document.querySelector(state.focusSel);
    if (target) target.focus({ preventScroll: true });
    state.focusSel = null;
  }
  state.lastPanel = state.panel;
  const qId = params.get('q');
  if (qId && route.kind === 'intent') {
    requestAnimationFrame(() => {
      const field = document.getElementById('q-' + qId);
      const card = document.getElementById('questions');
      if (card) card.classList.add('is-target');
      if (field) {
        field.scrollIntoView({ block: 'center' });
        const input = field.querySelector('input');
        if (input) input.focus({ preventScroll: true });
      }
    });
  } else if (state.initialized && !samePath) {
    const h1 = app.querySelector('h1');
    if (h1) h1.focus({ preventScroll: true });
  }
  const content = app.querySelector('.page, .public');
  if (content && state.initialized && !samePath) {
    content.classList.add('content-enter');
    setTimeout(() => content.classList.remove('content-enter'), 200);
  }
  if (content && state.animateNext === 'workspace') {
    content.classList.add('content-switch');
    setTimeout(() => content.classList.remove('content-switch'), 220);
    state.animateNext = null;
  }
  state.initialized = true;
  applyTheme();
  applyFrame();
  if (state.audit) setTimeout(runAudit, 80);
}

function focusWorkspaceTrigger() {
  const el = [...document.querySelectorAll('[data-action="open-workspace"]')].find(node => node.offsetParent !== null);
  if (el) el.focus({ preventScroll: true });
}
function syncWorkUrl() {
  if (classify(parseRoute().path).kind !== 'work') return;
  const p = new URLSearchParams();
  p.set('workspace', state.workspace);
  if (state.projectFilter !== 'all') p.set('project', state.projectFilter);
  history.replaceState(null, '', '#/work?' + p.toString());
}

function publicFrame(inner) {
  return `<header class="public__header"><a class="brand" href="#/" aria-label="Intentra — на главную">${brandLockup()}</a><div class="public__actions"><a class="btn btn--ghost" href="#/">На главную</a><a class="btn btn--secondary" href="#/login">Войти</a></div></header><main class="login-wrap">${inner}</main>`;
}
function registerScreen() {
  return publicFrame(`<div class="login-card login-card--wide">
    ${brandMark('login__mark')}
    <div class="page-head__eyebrow">Новое пространство</div>
    <h1>Создайте рабочее пространство</h1>
    <p class="login-card__lead">Пароля нет. Pocket ID подтвердит почту, а вы назовёте пространство и пригласите команду.</p>
    <form data-form="register" class="settings-form" style="margin-top:18px">
      <div class="field field--wide"><label class="field__label" for="registerWorkspace">Название пространства</label><input class="input" id="registerWorkspace" name="workspace" required placeholder="Например, Продуктовая платформа"></div>
      <div class="field field--wide"><label class="field__label" for="registerEmail">Рабочая почта</label><input class="input" id="registerEmail" name="email" type="email" required placeholder="name@example.com"></div>
      <div class="banner banner--info field--wide">${icon('shield', 'banner__icon')}<div class="banner__body"><div class="banner__title">Без паролей и хранения личности</div><div class="banner__text">Pocket ID подтверждает вход. Intentra получает имя, почту и идентификатор сессии.</div></div></div>
      <div class="project-create__foot field--wide"><a class="btn btn--ghost" href="#/login">Уже есть доступ</a><button class="btn btn--primary" type="submit">${icon('arrowRight')}Продолжить в Pocket ID</button></div>
    </form>
  </div>`);
}
function authErrorScreen() {
  return publicFrame(`<div class="login-card">
    ${brandMark('login__mark')}
    <span class="status status--danger">${dot('danger')}<span class="status__text">Вход не завершён</span></span>
    <h1 style="margin-top:12px">Pocket ID не подтвердил вход</h1>
    <p class="login-card__lead">Ссылка могла истечь или устройство отменило подтверждение. Данные не потеряны; начните вход снова.</p>
    <div class="login-card__actions"><a class="btn btn--primary btn--lg btn--block" href="#/login">Попробовать снова</a><a class="btn btn--ghost btn--block" href="#/work">Открыть демо</a></div>
    <div class="caption" style="margin-top:14px">Код ошибки: <span class="mono">OIDC-CALLBACK-EXPIRED</span></div>
  </div>`);
}
function publicNotFoundScreen() {
  return publicFrame(`<div class="login-card">
    ${brandMark('login__mark')}
    <div class="page-head__eyebrow">404 · публичная страница</div>
    <h1>Страница не найдена</h1>
    <p class="login-card__lead">Ссылка устарела или в адресе опечатка. Вернитесь на главную или откройте демо.</p>
    <div class="login-card__actions"><a class="btn btn--primary btn--lg btn--block" href="#/">На главную</a><a class="btn btn--secondary btn--block" href="#/work">Открыть демо</a></div>
  </div>`);
}

function publicShell(route) {
  if (route.kind === 'login') return `${skipLink()}<div class="public" id="main">${loginScreen()}</div>`;
  if (route.kind === 'register') return `${skipLink()}<div class="public" id="main">${registerScreen()}</div>`;
  if (route.kind === 'auth-error') return `${skipLink()}<div class="public" id="main">${authErrorScreen()}</div>`;
  if (route.kind === 'public-notfound') return `${skipLink()}<div class="public" id="main">${publicNotFoundScreen()}</div>`;
  return `${skipLink()}<div class="public" id="main">${landingScreen()}</div>`;
}

function init() {
  const routeParam = URLQ.get('route');
  if (routeParam) {
    history.replaceState(null, '', routeParam.startsWith('#') ? routeParam : '#' + routeParam);
  } else if (!location.hash) {
    history.replaceState(null, '', '#/work');
  }
  if (URLQ.get('chrome') === '0') document.body.classList.add('no-chrome');
  state.settings.theme = state.theme;
  if (['empty', 'error', 'offline'].includes(URLQ.get('scenario'))) state.scenario = URLQ.get('scenario');
  const ov = URLQ.get('overlay');
  if (ov === 'palette') state.palette = true;
  else if (['bell', 'user', 'project', 'tz', 'overflow'].includes(ov)) state.pop = ov;
  else if (['runner', 'details', 'invite', 'agent', 'member', 'more'].includes(ov)) state.sheet = ov;
  else if (ov === 'accept') { state.dialog = 'accept'; state.dialogIntent = 'i-mobile'; }
  else if (ov === 'cancel') { state.dialog = 'cancel'; state.dialogIntent = 'i-markdown'; }
  applyTheme();
  applyFrame();
  render();
  window.addEventListener('hashchange', () => {
    state.pop = null; state.palette = false; state.dialog = null; state.sheet = null;
    render();
  });
  window.addEventListener('resize', applyFrame);
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKeydown);
}

/* ---------- Audit (screenshots / verification) ---------- */
function runAudit() {
  if (document.getElementById('audit')) return;
  const main = document.querySelector('.main');
  const railEl = document.querySelector('.rail');
  const frame = document.getElementById('frame');
  const overflowing = [];
  $$('.app *').forEach(el => {
    if (el.closest('.code-block, .terminal__body, [data-allow-scroll], .palette__results, .pop-bell__list, .panel__body') ) return;
    if (el.scrollWidth > el.clientWidth + 2) {
      const st = getComputedStyle(el);
      if (st.overflowX === 'auto' || st.overflowX === 'scroll') return;
      overflowing.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').filter(Boolean).slice(0, 2).join('.')} ${el.scrollWidth}>${el.clientWidth}`);
    }
  });
  const data = {
    frame: state.frame,
    theme: state.theme,
    frameWidth: frame ? frame.getBoundingClientRect().width : null,
    frameHeight: frame ? frame.getBoundingClientRect().height : null,
    appWidth: document.querySelector('.app')?.clientWidth,
    mainScrollWidth: main ? main.scrollWidth : null,
    mainClientWidth: main ? main.clientWidth : null,
    docScrollWidth: document.documentElement.scrollWidth,
    docClientWidth: document.documentElement.clientWidth,
    rail: railEl ? { display: getComputedStyle(railEl).display, x: Math.round(railEl.getBoundingClientRect().x), y: Math.round(railEl.getBoundingClientRect().y), w: Math.round(railEl.getBoundingClientRect().width), h: Math.round(railEl.getBoundingClientRect().height), settingsY: (() => { const el = document.querySelector('.rail__settings'); return el ? Math.round(el.getBoundingClientRect().y) : null; })() } : null,
    shell: (() => { const el = document.querySelector('.shell'); return el ? { display: getComputedStyle(el).display, cols: getComputedStyle(el).gridTemplateColumns, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), styleH: getComputedStyle(el).height } : null; })(),
    workspace: (() => { const el = document.querySelector('.workspace'); return el ? { x: Math.round(el.getBoundingClientRect().x), w: Math.round(el.getBoundingClientRect().width) } : null; })(),
    sidebar: (() => { const el = document.querySelector('.sidebar'); return el ? { display: getComputedStyle(el).display, x: Math.round(el.getBoundingClientRect().x), w: Math.round(el.getBoundingClientRect().width) } : null; })(),
    topbar: (() => { const el = document.querySelector('.topbar'); return el ? { x: Math.round(el.getBoundingClientRect().x), w: Math.round(el.getBoundingClientRect().width) } : null; })(),
    app: (() => { const el = document.querySelector('.app'); return el ? { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), styleH: getComputedStyle(el).height, cqw: getComputedStyle(el).containerType } : null; })(),
    horizontalPageScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    overflowing: overflowing.slice(0, 12)
  };
  const pre = document.createElement('pre');
  pre.id = 'audit';
  pre.textContent = JSON.stringify(data, null, 2);
  document.body.appendChild(pre);
  document.title = 'AUDIT ' + (data.horizontalPageScroll ? 'FAIL' : 'OK');
}

window.__audit = runAudit;

init();
})();
