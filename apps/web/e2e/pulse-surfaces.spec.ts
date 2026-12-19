import type { Page } from "@playwright/test"
import { expect, test } from "@playwright/test"
import { auditLayout } from "./support/layout"
import { installPulseApi, intentId } from "./support/pulse"
import type { Role } from "./support/pulse"

const OWNER_WIDTHS = [1440, 1024, 390] as const
const ROLE_WIDTHS = [1024, 390] as const
const THEMES = ["dark", "light"] as const
type Theme = (typeof THEMES)[number]

const INVITE_TOKEN = "invite-token-2f4c"
const INHERITED_ACCESS = "Доступ наследуется от пространства."
const VIEWER_INTENT = "Вы наблюдатель: можно смотреть, но не менять."
const VIEWER_WORKSPACE = "Пространство доступно только для чтения."
const NEEDS_RUNNER = "Нужен раннер проекта web"
const TWO_QUESTIONS = "2 вопроса"

type RouteRow = {
  id: string
  path: string
  heading: string
  eyebrow?: string
  primary?: { kind: "button" | "link" | "textbox"; name: string }
  ownerControl?: string
  dialog?: string
  dialogFromUrl?: boolean
}

const OWNER_ROUTES: readonly RouteRow[] = [
  {
    id: "S1",
    path: "/work",
    heading: "Работа",
    primary: { kind: "button", name: "Новый интент" },
  },
  {
    id: "S2",
    path: `/intents/${intentId}`,
    heading: "Хранить интенты",
    primary: { kind: "button", name: "Детали" },
  },
  {
    id: "S3",
    path: `/intents/${intentId}?panel=execution&task=web-ui`,
    heading: "Хранить интенты",
    dialog: "Исполнение",
    dialogFromUrl: true,
  },
  {
    id: "S4",
    path: "/projects",
    heading: "Проекты",
    primary: { kind: "button", name: "Создать проект" },
    ownerControl: "Создать проект",
  },
  {
    id: "S5",
    path: "/projects/alpha",
    heading: "Alpha",
    primary: { kind: "button", name: "Обновить" },
  },
  {
    id: "S6",
    path: "/workspace",
    heading: "Пространство «Платформа»",
    primary: { kind: "button", name: "Пригласить участника" },
    ownerControl: "Пригласить участника",
  },
  {
    id: "S7",
    path: "/runners?workspace=platform&project=alpha",
    heading: "Раннеры",
    primary: { kind: "button", name: "Обновить" },
    ownerControl: "Пауза сборок",
  },
  {
    id: "S8",
    path: "/memory?workspace=platform&project=alpha",
    heading: "Память",
    primary: { kind: "textbox", name: "Поиск по памяти" },
  },
  {
    id: "S9",
    path: "/settings",
    heading: "Настройки",
    primary: { kind: "link", name: "Настройки уведомлений" },
  },
  {
    id: "S10",
    path: "/settings/notifications",
    heading: "Настройки уведомлений",
    primary: { kind: "link", name: "Изменить в настройках" },
  },
  {
    id: "S12",
    path: "/notifications?workspace=platform",
    heading: "Журнал",
    primary: { kind: "link", name: "К работе" },
  },
]

const PUBLIC_ROUTES: readonly { path: string; heading: string }[] = [
  { path: "/", heading: "Скажите, что нужно. Получите проверенный код." },
  { path: "/login", heading: "Вход в Intentra" },
  { path: "/register", heading: "Регистрация" },
  { path: "/auth/error", heading: "Не удалось завершить вход" },
  { path: "/missing-route", heading: "Страница не найдена" },
]

const setWidth = async (page: Page, width: number): Promise<void> => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
}

const setTheme = async (page: Page, theme: Theme): Promise<void> => {
  await page.addInitScript(
    (value: string) => window.localStorage.setItem("intentra.theme", value),
    theme,
  )
}

const main = (page: Page) => page.locator("#main-content")

const expectVisible = async (page: Page, row: RouteRow): Promise<void> => {
  if (row.dialogFromUrl === true) {
    await expect(page.locator("h1")).toHaveText(row.heading)
  } else {
    await expect(page.getByRole("heading", { name: row.heading, level: 1 })).toBeVisible()
  }
  if (row.eyebrow !== undefined) {
    await expect(page.getByText(row.eyebrow)).toBeVisible()
  }
  if (row.primary !== undefined) {
    await expect(main(page).getByRole(row.primary.kind, { name: row.primary.name })).toBeVisible()
  }
  if (row.ownerControl !== undefined) {
    await expect(main(page).getByRole("button", { name: row.ownerControl })).toBeVisible()
  }
}

const openDialog = async (page: Page, name: string): Promise<void> => {
  const dialog = page.getByRole("dialog", { name })
  await expect(dialog).toBeVisible()
}

const closeDialog = async (page: Page): Promise<void> => {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toBeHidden()
}

const audit = async (page: Page, label: string): Promise<void> => {
  await auditLayout(page, label)
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )
  expect(fits, `${label} has no page-level horizontal scroll`).toBe(true)
}

test("renders every surface and overlay at 1440, 1024 and 390 px in both themes", async ({
  page,
}) => {
  test.setTimeout(900_000)

  await installPulseApi(page, { role: "owner", signedIn: true, queueMode: "surface" })
  for (const row of OWNER_ROUTES) {
    for (const width of OWNER_WIDTHS) {
      for (const theme of THEMES) {
        await setWidth(page, width)
        await setTheme(page, theme)
        await page.goto(row.path)
        await expectVisible(page, row)
        if (row.dialog !== undefined) {
          await openDialog(page, row.dialog)
        }
        await audit(page, `${row.id} at ${String(width)} px in the ${theme} theme`)
        if (row.dialog !== undefined && row.dialogFromUrl !== true) {
          await closeDialog(page)
        }
      }
    }
  }

  for (const width of OWNER_WIDTHS) {
    for (const theme of THEMES) {
      const label = `${String(width)} px in the ${theme} theme`

      await setWidth(page, width)
      await setTheme(page, theme)
      await page.goto("/workspace")
      await expect(page.getByRole("heading", { name: "Пространство «Платформа»", level: 1 })).toBeVisible()
      await main(page).getByRole("button", { name: "Пригласить участника" }).click()
      await openDialog(page, "Пригласить участника")
      await audit(page, `O1 invite sheet at ${label}`)
      await closeDialog(page)

      await page.goto("/projects")
      await expect(page.getByRole("heading", { name: "Проекты", level: 1 })).toBeVisible()
      await main(page).getByRole("button", { name: "Создать проект" }).click()
      await openDialog(page, "Новый проект")
      await audit(page, `O2 project create sheet at ${label}`)
      await closeDialog(page)
    }
  }

  for (const theme of THEMES) {
    await setWidth(page, 390)
    await setTheme(page, theme)
    await page.goto("/settings")
    await expect(page.getByRole("heading", { name: "Настройки", level: 1 })).toBeVisible()
    await main(page).getByRole("button", { name: /^Часовой пояс/ }).click()
    await openDialog(page, "Часовой пояс")
    await audit(page, `O4 time zone sheet at 390 px in the ${theme} theme`)
    await closeDialog(page)
  }

  await installPulseApi(page, { signedIn: true, inviteOutcome: "not-found" })
  for (const width of OWNER_WIDTHS) {
    for (const theme of THEMES) {
      await setWidth(page, width)
      await setTheme(page, theme)
      await page.goto(`/invite#${INVITE_TOKEN}`)
      await expect(page.getByRole("heading", { name: "Приглашение", level: 1 })).toBeVisible()
      await expect(
        page.getByText("Приглашение недействительно. Попросите новое у пространства."),
      ).toBeVisible()
      await audit(page, `O3 invite accept at ${String(width)} px in the ${theme} theme`)
    }
  }

  await installPulseApi(page, { signedIn: false })
  for (const width of OWNER_WIDTHS) {
    for (const theme of THEMES) {
      await setWidth(page, width)
      await setTheme(page, theme)

      for (const surface of PUBLIC_ROUTES) {
        await page.goto(surface.path)
        await expect(page.getByRole("heading", { name: surface.heading, level: 1 })).toBeVisible()
        await expect(page.locator("h1")).toHaveCount(1)
        await expect(page.locator(".p-shell")).toHaveCount(0)
        await expect(page.locator('input[type="password"]')).toHaveCount(0)
        await audit(
          page,
          `S14 ${surface.path} at ${String(width)} px in the ${theme} theme`,
        )
      }
    }
  }

  await installPulseApi(page, { signedIn: true })
  for (const width of OWNER_WIDTHS) {
    for (const theme of THEMES) {
      await setWidth(page, width)
      await setTheme(page, theme)
      await page.goto("/cli")
      await expect(page.getByRole("heading", { name: "CLI", level: 1 })).toBeVisible()
      await expect(page.getByText("Терминал · тот же продукт")).toBeVisible()
      const webTarget = new URL("/work", page.url()).toString()
      await expect(main(page).getByRole("link", { name: webTarget })).toHaveAttribute(
        "href",
        webTarget,
      )
      await audit(page, `S13 CLI at ${String(width)} px in the ${theme} theme`)
    }
  }

  await installPulseApi(page, { role: "owner", signedIn: true, queueMode: "surface" })
  for (const width of ROLE_WIDTHS) {
    for (const theme of THEMES) {
      await setWidth(page, width)
      await setTheme(page, theme)
      await page.goto("/runners?workspace=platform")
      await expect(page.getByRole("heading", { name: "Раннеры", level: 1 })).toBeVisible()
      await expect(page.getByText(NEEDS_RUNNER)).toBeVisible()
      await audit(page, `S7 queue at ${String(width)} px in the ${theme} theme`)
    }
  }

  for (const width of ROLE_WIDTHS) {
    for (const theme of THEMES) {
      await setWidth(page, width)
      await setTheme(page, theme)
      await page.goto("/projects")
      const filters = page.getByRole("group", { name: "Фильтры проектов" })
      await expect(filters).toBeVisible()
      for (const filter of ["Все", "С раннером", "Без раннера", "Есть открытые интенты"]) {
        await expect(filters.getByRole("button", { name: filter }), filter).toBeVisible()
      }

      await page.goto("/work")
      await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
      await page.getByRole("button", { name: /Уведомления/ }).click()
      const bell = page.getByRole("dialog", { name: /Уведомления/ })
      await expect(bell).toBeVisible()
      await expect(bell.getByText(TWO_QUESTIONS)).toBeVisible()
      await expect(bell.getByRole("link", { name: /^Все/ })).toHaveAttribute(
        "href",
        "/notifications",
      )
      await audit(page, `O5 bell at ${String(width)} px in the ${theme} theme`)
      await page.keyboard.press("Escape")
    }
  }
})

test("shows owner controls and hides mutation controls from a viewer", async ({ page }) => {
  test.setTimeout(900_000)

  for (const role of ["owner", "editor", "viewer"] as const satisfies readonly Role[]) {
    await installPulseApi(page, { role, signedIn: true, queueMode: "surface" })
    for (const width of ROLE_WIDTHS) {
      await setWidth(page, width)
      await setTheme(page, "light")

      for (const row of OWNER_ROUTES) {
        await page.goto(row.path)
        if (row.dialogFromUrl === true) {
          await expect(page.locator("h1")).toHaveText(row.heading)
          if (row.dialog !== undefined) await openDialog(page, row.dialog)
        } else {
          await expect(page.getByRole("heading", { name: row.heading, level: 1 })).toBeVisible()
        }
        await audit(page, `${row.id} as ${role} at ${String(width)} px`)
      }

      await page.goto("/work")
      await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
      if (role === "viewer") {
        await expect(main(page).getByRole("button", { name: "Новый интент" })).toHaveCount(0)
        await expect(page.getByText("Вы наблюдатель: создание недоступно.")).toBeVisible()
      } else {
        await expect(main(page).getByRole("button", { name: "Новый интент" })).toBeVisible()
      }

      await page.goto(`/intents/${intentId}`)
      await expect(page.getByRole("heading", { name: "Хранить интенты", level: 1 })).toBeVisible()
      if (role === "viewer") {
        await page.getByText("Обсуждение", { exact: true }).click()
        await expect(page.getByText(VIEWER_INTENT)).toBeVisible()
      } else {
        await expect(page.getByText(VIEWER_INTENT)).toHaveCount(0)
      }

      await page.goto("/projects")
      await expect(page.getByRole("heading", { name: "Проекты", level: 1 })).toBeVisible()
      if (role === "owner") {
        await expect(main(page).getByRole("button", { name: "Создать проект" })).toBeVisible()
      } else {
        await expect(main(page).getByRole("button", { name: "Создать проект" })).toHaveCount(0)
      }

      await page.goto("/workspace")
      await expect(
        page.getByRole("heading", { name: "Пространство «Платформа»", level: 1 }),
      ).toBeVisible()
      if (role === "owner") {
        await expect(
          main(page).getByRole("button", { name: "Пригласить участника" }),
        ).toBeVisible()
        await expect(page.getByText(VIEWER_WORKSPACE)).toHaveCount(0)
      } else {
        await expect(
          main(page).getByRole("button", { name: "Пригласить участника" }),
        ).toHaveCount(0)
        await expect(page.getByText(VIEWER_WORKSPACE)).toBeVisible()
      }

      await page.goto("/runners?workspace=platform&project=alpha")
      await expect(page.getByRole("heading", { name: "Раннеры", level: 1 })).toBeVisible()
      await expect(main(page).getByRole("button", { name: "Пауза сборок" })).toBeVisible()
      if (role === "owner") {
        await expect(main(page).getByRole("button", { name: "Подключить раннер" })).toBeVisible()
      } else {
        await expect(main(page).getByRole("button", { name: "Подключить раннер" })).toHaveCount(0)
      }

      await page.goto("/projects/alpha/members")
      await expect(page.getByRole("heading", { name: "Alpha", level: 1 })).toBeVisible()
      await expect(page.getByText(INHERITED_ACCESS)).toBeVisible()
      await audit(page, `S5 inherited access as ${role} at ${String(width)} px`)
    }
  }

  await installPulseApi(page, { role: "owner", signedIn: true, isAdmin: true, queueMode: "surface" })
  for (const width of ROLE_WIDTHS) {
    await setWidth(page, width)
    await setTheme(page, "light")
    await page.goto("/agents")
    await expect(page.getByRole("heading", { name: "Агенты", level: 1 })).toBeVisible()
    await expect(page.getByText("Каталог · только администраторы")).toBeVisible()
    await expect(main(page).getByRole("button", { name: "Добавить агента" })).toBeVisible()
    await audit(page, `S11 agents as admin at ${String(width)} px`)
  }

  await installPulseApi(page, { role: "owner", signedIn: true, queueMode: "surface" })
  for (const width of ROLE_WIDTHS) {
    await setWidth(page, width)
    await setTheme(page, "light")
    await page.goto("/agents")
    await expect(page.getByRole("heading", { name: "Агенты", level: 1 })).toBeVisible()
    await expect(page.getByText("Нужны права администратора интентра.")).toBeVisible()
    await expect(main(page).getByRole("button", { name: "Добавить агента" })).toHaveCount(0)
    await audit(page, `S11 agents as non-admin at ${String(width)} px`)
  }
})
