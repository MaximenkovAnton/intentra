export const cliResources = {
  ru: {
  "eyebrow": "Терминал · тот же продукт",
  "title": "CLI",
  "purpose": "Четыре задачи теми же словами.",
  "transcript": {
    "title": "Транскрипт",
    "label": "Пример вывода CLI",
    "work": {
      "command": "intentra work --workspace platform",
      "needs": "Требует вас · Платформа · 4 проекта",
      "question": "1 вопрос · Выгрузка интентов в Markdown · 00000000-0000-4000-8000-000000000142 · backend, api, web",
      "failure": "Сбой · Ретрай раннера · 00000000-0000-4000-8000-000000000131 · api",
      "runner": "Раннер · web не подключён · 2 задачи ждут машину",
      "summary": "В работе · 2   В очереди · 1   Завершено сегодня · 0",
      "lane": "Ответы и запуск идут вне очереди сборок, когда у раннера есть резерв."
    },
    "open": {
      "command": "intentra intent show 00000000-0000-4000-8000-000000000142",
      "line": "Исполнение · ждёт ответа · 4 мин в состоянии",
      "scope": "Пространство: Платформа · проекты backend, api, web",
      "task": "Задача 2 из 5 · backend · парсер Markdown · macbook-antona",
      "question": "Открытый вопрос 00000000-0000-4000-8000-000000000143: Куда сохранять экспорт Markdown? · варианты: project-folder, download",
      "next": "Следующее: дописать историю статусов, поднять endpoint, передать web",
      "browser": "Открыть в браузере:"
    },
    "answer": {
      "command": "intentra intent answer 00000000-0000-4000-8000-000000000142 --escalation 00000000-0000-4000-8000-000000000143 --option project-folder",
      "sent": "✓ Ответ отправлен. Исполнение продолжается.",
      "next": "Состав: backend, api, web. Уведомление снято. Ссылка:"
    },
    "retry": {
      "command": "intentra intent retry 00000000-0000-4000-8000-000000000131",
      "line": "Проверка не прошла · lint · попытка 2 из 3",
      "next": "Повтор с последнего шага · позиция 2"
    }
  },
  "cards": {
    "label": "Команды CLI",
    "create": {
      "title": "Создать",
      "command": "intentra intent create --title \"Выгрузка в Markdown\" --statement \"Выгрузить интенты в Markdown\"",
      "text": "Создаст интент в активном проекте с названием и описанием."
    },
    "see": {
      "title": "Увидеть",
      "command": "intentra work --workspace platform",
      "text": "Решения, проекты в scope и очередь. Статус всегда словами."
    },
    "answer": {
      "title": "Ответить",
      "command": "intentra intent answer 00000000-0000-4000-8000-000000000142 --escalation 00000000-0000-4000-8000-000000000143 --option project-folder",
      "text": "Один вопрос: --option или --text. Ответ отправлен, исполнение продолжается."
    },
    "recover": {
      "title": "Восстановить",
      "command": "intentra intent retry 00000000-0000-4000-8000-000000000131",
      "text": "Повтор с последнего шага; причина падения названа."
    },
    "remember": {
      "title": "Помнить",
      "command": "intentra memory search \"экспорт\"",
      "text": "Источник, свежесть и проект. Полное содержимое остаётся на раннере."
    },
    "more": {
      "title": "Ещё",
      "runners": "intentra runner list",
      "help": "intentra help"
    },
    "machines": {
      "title": "Для машин",
      "text": "Флаги --json и --no-color; стабильные exit codes; ссылка на точный веб-адрес в каждой команде. Паролей и токенов в выводе нет."
    }
  },
  "exitCodes": {
    "title": "Коды выхода",
    "success": "Успех",
    "failure": "Ошибка выполнения",
    "usage": "Неверное использование",
    "config": "Конфигурация",
    "auth": "Вход или права",
    "daemon": "Демон не запущен",
    "notFound": "Не найдено",
    "conflict": "Конфликт состояния",
    "validation": "Проверка или ошибка сервера"
  }
},
  en: {
  "eyebrow": "Terminal · the same product",
  "title": "CLI",
  "purpose": "Four jobs in the same words.",
  "transcript": {
    "title": "Transcript",
    "label": "CLI output example",
    "work": {
      "command": "intentra work --workspace platform",
      "needs": "Needs you · Platform · 4 projects",
      "question": "1 question · Markdown export · 00000000-0000-4000-8000-000000000142 · backend, api, web",
      "failure": "Failure · Runner retry · 00000000-0000-4000-8000-000000000131 · api",
      "runner": "Runner · web is not connected · 2 jobs wait for a machine",
      "summary": "In progress · 2   Queued · 1   Completed today · 0",
      "lane": "Answers and starts run ahead of batch builds when the runner has a reserve."
    },
    "open": {
      "command": "intentra intent show 00000000-0000-4000-8000-000000000142",
      "line": "Execution · waiting for an answer · 4 min in state",
      "scope": "Workspace: Platform · projects backend, api, web",
      "task": "Task 2 of 5 · backend · Markdown parser · macbook-antona",
      "question": "Open question 00000000-0000-4000-8000-000000000143: Where should the Markdown export go? · options: project-folder, download",
      "next": "Next: finish the status history, add the endpoint, hand over to web",
      "browser": "Open in browser:"
    },
    "answer": {
      "command": "intentra intent answer 00000000-0000-4000-8000-000000000142 --escalation 00000000-0000-4000-8000-000000000143 --option project-folder",
      "sent": "✓ Answer sent. Execution continues.",
      "next": "Scope: backend, api, web. Notification cleared. Link:"
    },
    "retry": {
      "command": "intentra intent retry 00000000-0000-4000-8000-000000000131",
      "line": "Check failed · lint · attempt 2 of 3",
      "next": "Retry from the last step · position 2"
    }
  },
  "cards": {
    "label": "CLI commands",
    "create": {
      "title": "Create",
      "command": "intentra intent create --title \"Markdown export\" --statement \"Export intents to Markdown\"",
      "text": "Creates the intent in the active project with a title and statement."
    },
    "see": {
      "title": "See",
      "command": "intentra work --workspace platform",
      "text": "Decisions, projects in scope and the queue. Status is always in words."
    },
    "answer": {
      "title": "Answer",
      "command": "intentra intent answer 00000000-0000-4000-8000-000000000142 --escalation 00000000-0000-4000-8000-000000000143 --option project-folder",
      "text": "One question: --option or --text. The answer is sent, and execution continues."
    },
    "recover": {
      "title": "Recover",
      "command": "intentra intent retry 00000000-0000-4000-8000-000000000131",
      "text": "Retry from the last step; the cause of the failure is named."
    },
    "remember": {
      "title": "Remember",
      "command": "intentra memory search \"export\"",
      "text": "Source, freshness and project. Full content stays on the runner."
    },
    "more": {
      "title": "More",
      "runners": "intentra runner list",
      "help": "intentra help"
    },
    "machines": {
      "title": "For machines",
      "text": "The --json and --no-color flags; stable exit codes; the exact web address in every command. No passwords or tokens in the output."
    }
  },
  "exitCodes": {
    "title": "Exit codes",
    "success": "Success",
    "failure": "Operation failed",
    "usage": "Usage error",
    "config": "Configuration",
    "auth": "Sign-in or permission",
    "daemon": "Daemon is not running",
    "notFound": "Not found",
    "conflict": "State conflict",
    "validation": "Validation or server error"
  }
},
}
