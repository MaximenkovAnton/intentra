import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { collectConsoleErrors, expectNoConsoleErrors, installPulseApi } from "./support/pulse"

const RU = {
  h1: "Скажите, что нужно. Получите проверенный код.",
  cta: "Войти через Pocket ID",
  signIn: "Войти",
  demoLabel:
    "Иллюстрация: Intentra превращает намерение в организованный проверенный результат",
  language: "Язык интерфейса",
  theme: "Тема",
  register: "Регистрация",
  notice: "Регистрация пока закрыта",
  pocketId: "Войти через Pocket ID",
  back: "На главную",
  home: "Работа",
} as const

const EN = {
  h1: "Say what you need. Get verified code.",
  cta: "Sign in with Pocket ID",
  signIn: "Sign in",
  language: "Interface language",
  theme: "Theme",
} as const

const SECTION_IDS = ["hero", "how-it-works"] as const

const WIDTHS = [1440, 1200, 1024, 768, 390, 320] as const

const LOGIN_HREF = "/api/auth/login?redirect=%2Fwork"

const setPreferences = async (page: Page, theme: "dark" | "light", locale: "ru" | "en") => {
  await page.addInitScript(
    ([nextTheme, nextLocale]: [string, string]) => {
      localStorage.setItem("intentra.theme", nextTheme)
      localStorage.setItem("intentra.language", nextLocale)
    },
    [theme, locale] as [string, string],
  )
}

const openLanding = async (page: Page, locale: "ru" | "en" = "ru"): Promise<void> => {
  await page.goto("/")
  await expect(
    page.getByRole("heading", { level: 1, name: locale === "ru" ? RU.h1 : EN.h1 }),
  ).toBeVisible()
}

test("shows the hero, the sign-in CTA, the guarantees and the illustrative demo at 1440", async ({ page }) => {
  await installPulseApi(page, { signedIn: false })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openLanding(page)

  const main = page.locator("main#main-content")
  const cta = main.getByRole("link", { name: RU.cta }).first()
  await expect(main.getByRole("link", { name: RU.cta })).toHaveCount(1)
  await expect(cta).toBeVisible()
  await expect(cta).toHaveAttribute("href", LOGIN_HREF)
  await expect(main.getByRole("link", { name: "Как это работает" })).toHaveAttribute(
    "href",
    "#how-it-works",
  )
  for (const guarantee of ["Код остаётся на вашей машине", "Без паролей", "RU / EN"]) {
    await expect(main.locator(".p-landing__guarantees").getByText(guarantee, { exact: true })).toBeVisible()
  }
  await expect(page.getByRole("figure", { name: RU.demoLabel })).toBeVisible()
})

test("renders the one-screen landing in order", async ({ page }) => {
  await installPulseApi(page, { signedIn: false })
  await openLanding(page)

  const ids = await page
    .locator("#main-content section")
    .evaluateAll((sections) => sections.map((section) => section.id))
  expect(ids).toEqual([...SECTION_IDS])
  await expect(page.getByRole("heading", { name: "Один объект, четыре действия" })).toBeVisible()
  for (const heading of [
    "Сформулируйте намерение",
    "Ответьте на решения",
    "Следите за работой",
    "Примите результат",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible()
  }
  for (const removed of ["problem", "new-way", "platform", "trust", "final-cta"]) {
    await expect(page.locator(`#${removed}`)).toHaveCount(0)
  }
})

test("lays out the four steps in a row on desktop and a stack on phone", async ({ page }) => {
  await installPulseApi(page, { signedIn: false })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openLanding(page)

  const desktopTops = await page
    .locator(".p-landing__step-row")
    .evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().top)))
  expect(new Set(desktopTops).size).toBe(1)

  await page.setViewportSize({ width: 390, height: 900 })
  await openLanding(page)
  const phoneBoxes = await page
    .locator(".p-landing__step-row")
    .evaluateAll((rows) =>
      rows.map((row) => {
        const rect = row.getBoundingClientRect()
        return { top: Math.round(rect.top), left: Math.round(rect.left) }
      }),
    )
  expect(new Set(phoneBoxes.map((box) => box.top)).size).toBe(4)
  expect(new Set(phoneBoxes.map((box) => box.left)).size).toBe(1)
})

test("uses the 1280 container and a dominant hero at 1440", async ({ page }, testInfo) => {
  await installPulseApi(page, { signedIn: false })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openLanding(page)

  const containerWidth = await page
    .locator("#main-content .p-public__container")
    .first()
    .evaluate((container) => container.getBoundingClientRect().width)
  expect(containerWidth).toBeGreaterThanOrEqual(1200)
  expect(containerWidth).toBeLessThanOrEqual(1296)

  const demoHeight = await page
    .locator(".p-landing-demo")
    .evaluate((demo) => demo.getBoundingClientRect().height)
  expect(demoHeight).toBeGreaterThanOrEqual(520)

  const heroHeight = await page
    .locator("#hero")
    .evaluate((hero) => hero.getBoundingClientRect().height)
  expect(heroHeight).toBeGreaterThanOrEqual(640)

  const sectionHeights = await page
    .locator("#main-content section")
    .evaluateAll((sections) => sections.map((section) => section.getBoundingClientRect().height))
  for (const height of sectionHeights) expect(height).toBeGreaterThanOrEqual(240)

  await testInfo.attach("landing-1440-dark-ru.png", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  })
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto("/")
  await testInfo.attach("landing-1200-dark-ru.png", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  })
})

for (const width of WIDTHS) {
  test(`keeps the landing inside the ${String(width)} px viewport in both themes and languages`, async ({
    page,
  }, testInfo) => {
    await installPulseApi(page, { signedIn: false })
    await page.setViewportSize({ width, height: 900 })

    for (const theme of ["dark", "light"] as const) {
      for (const locale of ["ru", "en"] as const) {
        await setPreferences(page, theme, locale)
        await openLanding(page, locale)

        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme)
        expect(await page.evaluate(() => document.documentElement.lang)).toBe(locale)

        const layout = await page.evaluate(() => ({
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: document.documentElement.clientWidth,
        }))
        expect(
          layout.documentWidth,
          `${String(width)} px ${theme} ${locale} overflows`,
        ).toBeLessThanOrEqual(layout.viewportWidth)

        const labels = locale === "ru" ? RU : EN
        const cta = page
          .locator("main#main-content")
          .getByRole("link", { name: labels.cta })
          .first()
        await expect(cta).toBeVisible()
        const clipped = await cta.evaluate((link) => {
          const rect = link.getBoundingClientRect()
          return rect.left < 0 || rect.right > document.documentElement.clientWidth
        })
        expect(clipped).toBe(false)
        expect((await cta.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)

        const banner = page.getByRole("banner")
        for (const control of await banner.getByRole("combobox").all()) {
          const box = await control.boundingBox()
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
        }
        const signInBox = await banner.getByRole("link", { name: labels.signIn }).boundingBox()
        expect(signInBox?.height ?? 0).toBeGreaterThanOrEqual(44)

        await testInfo.attach(`landing-${String(width)}-${theme}-${locale}.png`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        })
      }
    }
  })
}

test("keeps the public header aligned and the switches working", async ({ page }) => {
  await installPulseApi(page, { signedIn: false })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openLanding(page)

  const headerBox = await page.locator(".p-public__header .p-public__container").boundingBox()
  const mainBox = await page.locator("#main-content .p-public__container").first().boundingBox()
  expect(headerBox?.x ?? -1).toBeCloseTo(mainBox?.x ?? 0, 0)
  expect(headerBox?.width ?? 0).toBeCloseTo(mainBox?.width ?? 1, 0)

  const banner = page.getByRole("banner")
  await banner.getByRole("combobox", { name: RU.language }).selectOption("en")
  await expect(page.getByRole("heading", { level: 1, name: EN.h1 })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem("intentra.language"))).toBe("en")

  await banner.getByRole("combobox", { name: EN.theme }).selectOption("light")
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
    .toBe("light")
  expect(await page.evaluate(() => localStorage.getItem("intentra.theme"))).toBe("light")

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await openLanding(page, "en")
    await expect(banner.getByRole("link", { name: "Intentra" })).toBeVisible()
    await expect(banner.getByRole("combobox", { name: EN.language })).toBeVisible()
    await expect(banner.getByRole("combobox", { name: EN.theme })).toBeVisible()
    await expect(banner.getByRole("link", { name: EN.signIn })).toBeVisible()
  }
})

test("starts Pocket ID sign-in from the primary hero CTA", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page)
  await installPulseApi(page, { signedIn: false })
  await openLanding(page)

  await page
    .locator("main#main-content")
    .getByRole("link", { name: RU.cta })
    .first()
    .click()
  await expect(page).toHaveURL(/\/work$/)
  await expect(page.getByRole("heading", { level: 1, name: RU.home })).toBeVisible()
  expectNoConsoleErrors(consoleErrors)
})

test("redirects a signed-in visitor from / and /register to the Work home", async ({ page }) => {
  await installPulseApi(page, { signedIn: true })
  await page.goto("/")
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  expect(new URL(page.url()).pathname).toBe("/work")
  await expect(page.getByRole("heading", { level: 1, name: RU.home })).toBeVisible()

  await page.goto("/register")
  await expect(page).toHaveURL(/\/work(\?.*)?$/)
  expect(new URL(page.url()).pathname).toBe("/work")
})

test("reaches the content by keyboard with a visible focus ring", async ({ page }) => {
  await installPulseApi(page, { signedIn: false })
  await openLanding(page)

  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: "К содержимому" })).toBeFocused()
  const ring = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement ?? document.body)
    return { width: style.outlineWidth, style: style.outlineStyle }
  })
  expect(ring).toEqual({ width: "2px", style: "solid" })

  await page.keyboard.press("Enter")
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.id ?? ""))
    .toBe("main-content")
})

test("keeps the landing still when the visitor prefers reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await installPulseApi(page, { signedIn: false })
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1, name: RU.h1 })).toBeVisible()

  const motion = await page.evaluate(() => {
    const fill = document.querySelector(".p-landing-demo__progress-fill")
    const root = getComputedStyle(document.documentElement)
    return {
      fillAnimation: fill === null ? null : getComputedStyle(fill).animationName,
      baseDuration: root.getPropertyValue("--duration-base").trim(),
    }
  })
  expect(motion.fillAnimation).toBe("none")
  expect(motion.baseDuration).toBe("0.001ms")
})
