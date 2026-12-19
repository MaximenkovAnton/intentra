import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"

export const LAYOUT_WIDTHS = [1440, 1280, 1024, 768, 390, 720] as const

export const MIN_INTERACTIVE_GAP = 8

export const INTERACTIVE_SELECTOR =
  'a[href], button, input, select, textarea, summary, [role="button"], [tabindex="0"]'

export type InteractiveBox = {
  x: number
  y: number
  width: number
  height: number
  label: string
  layer: string
}

const describeBox = (box: InteractiveBox): string => `${box.label} @ ${String(box.x)},${String(box.y)}`

const overlaps = (left: InteractiveBox, right: InteractiveBox): boolean =>
  left.x < right.x + right.width &&
  right.x < left.x + left.width &&
  left.y < right.y + right.height &&
  right.y < left.y + left.height

const gapBetween = (left: InteractiveBox, right: InteractiveBox): number => {
  const dx = Math.max(0, right.x - (left.x + left.width), left.x - (right.x + right.width))
  const dy = Math.max(0, right.y - (left.y + left.height), left.y - (right.y + right.height))
  return Math.hypot(dx, dy)
}

export const collectInteractiveBoxes = async (page: Page): Promise<InteractiveBox[]> => {
  return page.evaluate((selector) => {
    const visible = (element: Element): boolean => {
      const closedDetails = element.closest("details:not([open])")
      if (closedDetails !== null) {
        const summary = closedDetails.querySelector(":scope > summary")
        if (summary === null || !summary.contains(element)) return false
      }
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return false
      const style = window.getComputedStyle(element)
      if (
        style.visibility === "hidden" ||
        style.display === "none" ||
        style.pointerEvents === "none" ||
        Number(style.opacity) === 0
      ) {
        return false
      }
      return true
    }
    // A fixed or sticky ancestor is its own stacking layer: the phone bottom bar and the
    // shell top bar overlay page content by design, so only same-layer pairs are compared.
    const layers = new Map<Element, string>()
    const layerOf = (element: Element): string => {
      let node: Element | null = element
      while (node !== null) {
        const position = window.getComputedStyle(node).position
        if (position === "fixed" || position === "sticky") {
          const known = layers.get(node)
          if (known !== undefined) return known
          const created = `layer-${String(layers.size)}`
          layers.set(node, created)
          return created
        }
        node = node.parentElement
      }
      return "page"
    }
    const boxes: {
      x: number
      y: number
      width: number
      height: number
      label: string
      layer: string
    }[] = []
    for (const element of document.querySelectorAll(selector)) {
      if ((element.parentElement?.closest(selector) ?? null) !== null) continue
      if (!visible(element)) continue
      const rect = element.getBoundingClientRect()
      const label =
        element.getAttribute("aria-label") ??
        element.getAttribute("title") ??
        (element.textContent ?? "").trim().slice(0, 60)
      boxes.push({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        label: label === "" ? element.tagName.toLowerCase() : label,
        layer: layerOf(element),
      })
    }
    return boxes
  }, INTERACTIVE_SELECTOR)
}

export const auditLayout = async (page: Page, label: string): Promise<void> => {
  const width = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(
    width.scrollWidth,
    `${label} has no page-level horizontal scroll`,
  ).toBeLessThanOrEqual(width.clientWidth)

  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll("button, label")]
      .filter((element) => {
        const rect = element.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) return false
        return element.scrollHeight > element.clientHeight + 1
      })
      .map((element) => {
        const text = element.getAttribute("aria-label") ?? (element.textContent ?? "").trim().slice(0, 60)
        return `${text === "" ? element.tagName.toLowerCase() : text} is clipped`
      }),
  )
  expect(clipped, `${label} has no clipped controls`).toEqual([])

  const boxes = await collectInteractiveBoxes(page)
  const overlapping: string[] = []
  const tooClose: string[] = []

  for (let index = 0; index < boxes.length; index += 1) {
    for (let other = index + 1; other < boxes.length; other += 1) {
      const left = boxes[index]
      const right = boxes[other]
      if (left === undefined || right === undefined) continue
      if (left.layer !== right.layer) continue
      if (overlaps(left, right)) {
        overlapping.push(`${describeBox(left)} overlaps ${describeBox(right)}`)
        continue
      }
      const gap = gapBetween(left, right)
      if (gap < MIN_INTERACTIVE_GAP) {
        tooClose.push(`${describeBox(left)} is ${String(Math.round(gap))} px from ${describeBox(right)}`)
      }
    }
  }

  expect(overlapping, `${label} has no overlapping interactive elements`).toEqual([])
  expect(tooClose, `${label} keeps an ${String(MIN_INTERACTIVE_GAP)} px gap between interactive elements`).toEqual(
    [],
  )
}
