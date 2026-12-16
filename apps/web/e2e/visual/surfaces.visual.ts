import type { Page } from "@playwright/test"
import { expect, test } from "@playwright/test"
import { installPulseApi, intentId } from "../support/pulse"
import type { PulseOptions } from "../support/pulse"

const FIXED_TIME = new Date("2026-01-05T12:00:00.000Z")

const VIEWPORTS = {
  desktop: { width: 1440, height: 1000 },
  tablet: { width: 1024, height: 1000 },
  phone: { width: 390, height: 844 },
} as const

type ViewportName = keyof typeof VIEWPORTS
type VisualTheme = "dark" | "light"

const CARET_CSS = `
*,
*::before,
*::after {
  caret-color: transparent !important;
}
html {
  scroll-behavior: auto !important;
}
`

type Scenario = {
  name: string
  path: string
  viewport?: ViewportName
  theme?: VisualTheme
  options?: PulseOptions
  interact?: (page: Page) => Promise<void>
}

const surfaceMatrix = (
  name: string,
  path: string,
  options: PulseOptions = {},
): Scenario[] => [
  { name: `${name}-1440-dark`, path, options },
  { name: `${name}-1024-dark`, path, viewport: "tablet", options },
  { name: `${name}-390-dark`, path, viewport: "phone", options },
  { name: `${name}-1440-light`, path, theme: "light", options },
]

const SCENARIOS: readonly Scenario[] = [
  ...surfaceMatrix("work", "/work"),
  ...surfaceMatrix("intent-question", `/intents/${intentId}`),
  ...surfaceMatrix("runners", "/runners?workspace=platform&project=alpha", {
    queueMode: "surface",
  }),
  ...surfaceMatrix("workspace", "/workspace"),
  ...surfaceMatrix("projects", "/projects"),
  ...surfaceMatrix("project", "/projects/alpha"),
  ...surfaceMatrix("settings", "/settings"),
  {
    name: "work-empty-1440-dark",
    path: "/work",
    options: { workMode: "empty" },
  },
  {
    name: "work-error-1440-dark",
    path: "/work",
    options: { workMode: "error" },
  },
  {
    name: "intent-building-1440-dark",
    path: `/intents/${intentId}`,
    options: { intentStatus: "building" },
  },
  {
    name: "intent-accepted-1440-dark",
    path: `/intents/${intentId}`,
    options: { intentStatus: "accepted" },
  },
  { name: "panel-spec-1440-dark", path: `/intents/${intentId}?panel=spec` },
  { name: "panel-plan-1440-dark", path: `/intents/${intentId}?panel=plan` },
  {
    name: "panel-execution-1440-dark",
    path: `/intents/${intentId}?panel=execution`,
  },
  { name: "panel-checks-1440-dark", path: `/intents/${intentId}?panel=checks` },
  {
    name: "panel-acceptance-1440-dark",
    path: `/intents/${intentId}?panel=acceptance`,
  },
  {
    name: "panel-spec-390-dark",
    path: `/intents/${intentId}?panel=spec`,
    viewport: "phone",
  },
  {
    name: "accept-dialog-1440-dark",
    path: `/intents/${intentId}?panel=acceptance`,
    interact: async (page) => {
      await page.getByRole("button", { name: "Принять", exact: true }).first().click()
      await expect(
        page.getByRole("dialog", { name: "Принять результат?" }),
      ).toBeVisible()
    },
  },
  {
    name: "workspace-danger-1440-dark",
    path: "/workspace",
    interact: async (page) => {
      await page.getByRole("button", { name: "Удалить пространство" }).click()
      await expect(
        page.getByRole("dialog", { name: "Удалить пространство «Платформа»?" }),
      ).toBeVisible()
    },
  },
  {
    name: "priority-menu-1440-dark",
    path: "/work",
    interact: async (page) => {
      await page.locator(".p-work-row__priority").first().click()
      await expect(page.getByRole("menu")).toBeVisible()
    },
  },
  {
    name: "priority-sheet-390-dark",
    path: "/work",
    viewport: "phone",
    interact: async (page) => {
      await page.locator(".p-work-row__priority").first().click()
      await expect(page.getByRole("dialog", { name: "Приоритет" })).toBeVisible()
    },
  },
  {
    name: "command-palette-1440-dark",
    path: "/work",
    interact: async (page) => {
      await page.locator(".p-palette-trigger").click()
      await expect(
        page.getByRole("dialog", { name: "Поиск или команда" }),
      ).toBeVisible()
    },
  },
  {
    name: "command-palette-390-dark",
    path: "/work",
    viewport: "phone",
    interact: async (page) => {
      await page.locator(".p-palette-trigger").click()
      await expect(
        page.getByRole("dialog", { name: "Поиск или команда" }),
      ).toBeVisible()
      await expect(page.getByRole("button", { name: "Закрыть" })).toBeVisible()
    },
  },
  {
    name: "connect-runner-1440-dark",
    path: "/runners?workspace=platform&project=alpha",
    options: { queueMode: "surface" },
    interact: async (page) => {
      await page
        .getByRole("button", { name: "Подключить раннер", exact: true })
        .first()
        .click()
      const dialog = page.getByRole("dialog", { name: "Подключить раннер" })
      await expect(dialog).toBeVisible()
      await dialog
        .getByRole("button", { name: "Создать токен регистрации", exact: true })
        .click()
      await expect(dialog.getByText("Команда на машине")).toBeVisible()
      await expect(dialog.getByText(/intentra daemon register/)).toBeVisible()
    },
  },
  {
    name: "runner-detail-1440-dark",
    path: "/runners?workspace=platform&project=alpha",
    options: { queueMode: "surface" },
    interact: async (page) => {
      await page.getByRole("button", { name: "Детали", exact: true }).first().click()
      await expect(
        page.getByRole("dialog", { name: "Runner: macbook-antona" }),
      ).toBeVisible()
    },
  },
  {
    name: "invite-sheet-1440-dark",
    path: "/workspace",
    interact: async (page) => {
      await page
        .getByRole("button", { name: "Пригласить участника", exact: true })
        .click()
      await expect(
        page.getByRole("dialog", { name: "Пригласить участника" }),
      ).toBeVisible()
    },
  },
  {
    name: "project-create-1440-dark",
    path: "/projects",
    interact: async (page) => {
      await page.getByRole("button", { name: "Создать проект", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Новый проект" })).toBeVisible()
    },
  },
  {
    name: "more-sheet-390-dark",
    path: "/work",
    viewport: "phone",
    interact: async (page) => {
      await page.getByRole("button", { name: "Ещё", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Ещё" })).toBeVisible()
    },
  },
  {
    name: "landing-1440-dark",
    path: "/",
    options: { signedIn: false },
  },
  {
    name: "landing-390-dark",
    path: "/",
    viewport: "phone",
    options: { signedIn: false },
  },
  {
    name: "landing-1440-light",
    path: "/",
    theme: "light",
    options: { signedIn: false },
  },
  {
    name: "cli-1440-dark",
    path: "/cli",
    options: { signedIn: true },
  },
  {
    name: "agents-admin-1440-light",
    path: "/agents",
    theme: "light",
    options: { role: "owner", signedIn: true, isAdmin: true },
  },
  {
    name: "memory-1440-dark",
    path: "/memory?workspace=platform",
  },
  {
    name: "memory-390-dark",
    path: "/memory?workspace=platform",
    viewport: "phone",
  },
]

const keepEventStreamOpen = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    class OpenEventSource extends EventTarget {
      url: string
      readyState = 0
      withCredentials: boolean
      onopen: ((this: EventSource, event: Event) => unknown) | null = null
      onmessage: ((this: EventSource, event: MessageEvent) => unknown) | null = null
      onerror: ((this: EventSource, event: Event) => unknown) | null = null

      constructor(url: string | URL, init?: EventSourceInit) {
        super()
        this.url = String(url)
        this.withCredentials = init?.withCredentials ?? false
        window.setTimeout(() => {
          this.readyState = 1
          const event = new Event("open")
          this.onopen?.call(this as unknown as EventSource, event)
          this.dispatchEvent(event)
        }, 0)
      }

      close(): void {
        this.readyState = 2
      }
    }

    Object.defineProperty(window, "EventSource", {
      value: OpenEventSource,
      writable: true,
      configurable: true,
    })
  })
}

const waitForImages = async (page: Page): Promise<void> => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      Array.from(document.images).map(async (image) => {
        if (image.complete) return
        await new Promise<void>((resolve) => {
          image.addEventListener("load", () => resolve(), { once: true })
          image.addEventListener("error", () => resolve(), { once: true })
        })
      }),
    )
  })
}

const settle = async (page: Page): Promise<void> => {
  await expect(page.locator("h1").first()).toBeVisible()
  await page.waitForTimeout(250)
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
  await waitForImages(page)
  await page.waitForTimeout(100)
}

const openScenario = async (
  page: Page,
  scenario: Scenario,
): Promise<void> => {
  await page.setViewportSize(VIEWPORTS[scenario.viewport ?? "desktop"])
  await page.clock.setFixedTime(FIXED_TIME)
  await page.addInitScript(
    (theme: string) => {
      window.localStorage.setItem("intentra.language", "ru")
      window.localStorage.setItem("intentra.theme", theme)
      window.localStorage.setItem("intentra.motion", "off")
    },
    scenario.theme ?? "dark",
  )
  await keepEventStreamOpen(page)
  await installPulseApi(page, {
    role: "owner",
    signedIn: true,
    ...(scenario.options ?? {}),
  })
  await page.goto(scenario.path, { waitUntil: "load" })
  await page.addStyleTag({ content: CARET_CSS })
  await settle(page)
  if (scenario.interact !== undefined) {
    await scenario.interact(page)
    await settle(page)
  }
}

for (const scenario of SCENARIOS) {
  test(scenario.name, async ({ page }) => {
    await openScenario(page, scenario)
    await expect(page).toHaveScreenshot(`${scenario.name}.png`)
  })
}
