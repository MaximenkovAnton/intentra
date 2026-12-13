import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { intent, intentId, installPulseApi } from "./support/pulse"

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

type Surface = { name: string; path: string; heading?: string; panelHeading?: string }

const AUTHENTICATED_SURFACES: Surface[] = [
  { name: "intent", path: `/intents/${intentId}`, heading: intent.title },
  {
    name: "intent-execution",
    path: `/intents/${intentId}?panel=execution`,
    panelHeading: "Исполнение",
  },
  {
    name: "intent-acceptance",
    path: `/intents/${intentId}?panel=acceptance`,
    panelHeading: "Приёмка",
  },
  { name: "notifications", path: "/settings/notifications", heading: "Настройки уведомлений" },
]

const setTheme = async (page: Page, theme: "dark" | "light"): Promise<void> => {
  await page.addInitScript((value) => localStorage.setItem("intentra.theme", value), theme)
}

const scan = async (page: Page, label: string): Promise<void> => {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "unknown"}): ${violation.nodes
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  )
  expect(violations, `${label} has WCAG 2.2 AA violations`).toEqual([])
}

test("has no axe violations on the Work home at 390, 768 and 1200 px in both themes", async ({
  page,
}, testInfo) => {
  await installPulseApi(page, { role: "owner", signedIn: true })

  for (const width of [390, 768, 1200]) {
    for (const theme of ["dark", "light"] as const) {
      await setTheme(page, theme)
      await page.setViewportSize({ width, height: 900 })
      await page.goto("/work")
      await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
      await expect(page.getByText("2 ответа ждут · 1 исполнитель свободен")).toBeVisible()
      await scan(page, `work at ${String(width)} px in the ${theme} theme`)
      await testInfo.attach(`work-${String(width)}-${theme}.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      })
    }
  }
})

for (const width of [390, 768, 1200]) {
  for (const theme of ["dark", "light"] as const) {
    test(`has no axe violations on the core surfaces at ${String(width)} px in the ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await setTheme(page, theme)
      await installPulseApi(page, { role: "owner", signedIn: true })
      await page.setViewportSize({ width, height: 900 })

      for (const surface of AUTHENTICATED_SURFACES) {
        await page.goto(surface.path)
        if (surface.panelHeading === undefined) {
          await expect(
            page.getByRole("heading", { name: surface.heading ?? intent.title, level: 1 }),
          ).toBeVisible()
        } else {
          await expect(
            page.getByRole("dialog").getByRole("heading", { name: surface.panelHeading }),
          ).toBeVisible()
        }
        await scan(page, `${surface.name} at ${String(width)} px in the ${theme} theme`)
        await testInfo.attach(`${surface.name}-${String(width)}-${theme}.png`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        })
      }
    })
  }
}

for (const width of [390, 1200]) {
  test(`has no axe violations on the public landing at ${String(width)} px`, async ({ page }) => {
    await installPulseApi(page, { signedIn: false })
    await page.setViewportSize({ width, height: 900 })
    for (const theme of ["dark", "light"] as const) {
      await setTheme(page, theme)
      await page.goto("/")
      await expect(
        page.getByRole("heading", { name: "Расскажите Intentra, чего вы хотите достичь." }),
      ).toBeVisible()
      await scan(page, `landing at ${String(width)} px in the ${theme} theme`)
    }
  })
}

test("turns every animation off when the visitor prefers reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await installPulseApi(page, { role: "owner", signedIn: true, workDelayMs: 8000 })
  await page.goto("/work", { waitUntil: "commit" })
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect(page.locator(".p-skeleton").first()).toBeVisible({ timeout: 10_000 })

  const motion = await page.evaluate(() => {
    const skeleton = document.querySelector(".p-skeleton")
    const root = getComputedStyle(document.documentElement)
    return {
      skeletonAnimation: skeleton === null ? null : getComputedStyle(skeleton).animationName,
      baseDuration: root.getPropertyValue("--duration-base").trim(),
      shimmerDuration: root.getPropertyValue("--duration-shimmer").trim(),
    }
  })
  expect(motion.baseDuration).toBe("0.001ms")
  expect(motion.shimmerDuration).toBe("0.001ms")
  expect(motion.skeletonAnimation).toBe("none")
})

const TEXT_SPACING = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
`

for (const testCase of [
  { name: "RU at 390 px", locale: "ru", width: 390 },
  { name: "EN at 390 px", locale: "en", width: 390 },
  { name: "RU reflow at 320 px", locale: "ru", width: 320 },
  { name: "RU at 200% zoom (640 CSS px)", locale: "ru", width: 640 },
]) {
  test(`keeps the page reflowable with WCAG text spacing, ${testCase.name}`, async ({ page }) => {
    await page.addInitScript(
      (locale) => localStorage.setItem("intentra.language", locale),
      testCase.locale,
    )
    await installPulseApi(page, { role: "owner", signedIn: true })
    await page.setViewportSize({ width: testCase.width, height: 900 })
    await page.goto("/work")
    await page.addStyleTag({ content: TEXT_SPACING })
    await expect(
      page.getByRole("heading", { name: testCase.locale === "en" ? "Work" : "Работа" }),
    ).toBeVisible()

    const layout = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      clippedControls: [...document.querySelectorAll("button, label")].filter(
        (element) => element.scrollHeight > element.clientHeight + 1,
      ).length,
      lang: document.documentElement.lang,
    }))
    expect(layout.lang).toBe(testCase.locale)
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth)
    expect(layout.clippedControls).toBe(0)
  })
}

test("walks the keyboard from the skip link through the palette and back to the surface heading", async ({
  page,
}) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/projects")
  await expect(page.getByRole("heading", { name: "Проекты" })).toBeVisible()

  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: "Перейти к содержимому" })).toBeFocused()
  const ring = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement ?? document.body)
    return { width: style.outlineWidth, style: style.outlineStyle }
  })
  expect(ring).toEqual({ width: "2px", style: "solid" })
  await page.keyboard.press("Enter")
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.id ?? ""))
    .toBe("main-content")

  await page.keyboard.press("Control+k")
  const palette = page.getByRole("dialog", { name: "Команда или переход" })
  await expect(palette).toBeVisible()
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press("Tab")
    expect(
      await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null),
    ).toBe(true)
  }
  await page.keyboard.press("Escape")
  await expect(palette).toBeHidden()
  await expect(
    page.getByRole("button", { name: "Поиск по Intentra и её возможностям…" }).first(),
  ).toBeFocused()

  await page.getByRole("link", { name: "Работа", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Работа", level: 1 })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName ?? ""))
    .toBe("H1")
})

test("announces connectivity through exactly three polite live regions", async ({ context, page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()

  const regions = page.locator('[aria-live="polite"]')
  await expect(regions).toHaveCount(3)
  await expect(page.locator("#live-progress")).toBeEmpty()
  await expect(page.locator("#live-escalations")).toBeEmpty()
  await expect(page.locator("#live-connectivity")).toHaveText(
    "Живые обновления приостановлены. Переподключаемся…",
  )

  await context.setOffline(true)
  await expect(page.locator("#live-connectivity")).toHaveText(
    "Нет связи. Показаны последние загруженные данные.",
  )
  await expect(page.locator(".p-banner__content").first()).toBeVisible()

  await context.setOffline(false)
  await expect(page.locator("#live-connectivity")).toHaveText(
    "Живые обновления приостановлены. Переподключаемся…",
  )
})

test("keeps a solid 2 px focus ring in forced colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" })
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.goto("/work")
  await expect(page.getByRole("heading", { name: "Работа" })).toBeVisible()
  await page.keyboard.press("Tab")
  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement ?? document.body)
    return { width: style.outlineWidth, style: style.outlineStyle }
  })
  expect(outline).toEqual({ width: "2px", style: "solid" })
})

test("does not re-ask for a notification permission the browser denied", async ({ page }) => {
  await installPulseApi(page, { role: "owner", signedIn: true })
  await page.addInitScript(() => {
    if (typeof Notification === "undefined") return
    const probe = window as unknown as { pushPermissionRequests: number }
    probe.pushPermissionRequests = 0
    Object.defineProperty(Notification, "permission", {
      configurable: true,
      get: () => "denied",
    })
    Object.defineProperty(Notification, "requestPermission", {
      configurable: true,
      writable: true,
      value: () => {
        probe.pushPermissionRequests += 1
        return Promise.resolve("default")
      },
    })
  })
  const subscriptionPosts: string[] = []
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/channels/push/subscriptions"
    ) {
      subscriptionPosts.push(request.url())
    }
  })

  await page.goto("/settings/notifications")
  await expect(
    page.getByRole("heading", { name: "Настройки уведомлений", level: 1 }),
  ).toBeVisible()
  expect(await page.evaluate(() => Notification.permission)).toBe("denied")

  const push = page
    .getByRole("group", { name: "Требуется ответ" })
    .getByRole("checkbox", { name: "Push" })
  await push.click()

  expect(
    await page.evaluate(
      () => (window as unknown as { pushPermissionRequests: number }).pushPermissionRequests,
    ),
  ).toBe(0)
  await expect(
    page.getByText("Push выключен в браузере. Разрешите уведомления в настройках сайта."),
  ).toBeVisible()
  expect(subscriptionPosts).toEqual([])
})
