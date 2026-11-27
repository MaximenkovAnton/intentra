#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { basename, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"

const SCRIPT_PATH = fileURLToPath(import.meta.url)
const SCRIPT_DIR = resolve(SCRIPT_PATH, "..")
const WEB_ROOT = resolve(SCRIPT_DIR, "..")
const DIST_DIR = join(WEB_ROOT, "dist")
const FONT_SEARCH_DIRS = ["dist/fonts", "dist/assets", "public/fonts"]
const MANIFEST_PATH = join(DIST_DIR, ".vite/manifest.json")

export const JS_BUDGET_BYTES = 184320
export const CSS_BUDGET_BYTES = 30720
export const FONT_BUDGET_BYTES = 184320
export const FONT_COUNT = 4
export const GALLERY_SENTINEL = "data-design-gallery"
export const BUDGET_PATHS = {
  webRoot: WEB_ROOT,
  dist: DIST_DIR,
  manifest: MANIFEST_PATH,
  fontSearchDirs: FONT_SEARCH_DIRS,
}

const KB = 1024

const formatKb = (bytes) => `${(bytes / KB).toFixed(2)} KB`

export const walkFiles = (dir) => {
  if (!existsSync(dir)) return []
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walkFiles(full))
    else files.push(full)
  }
  return files
}

export const findEntryKey = (manifest) => {
  const entry = Object.keys(manifest).find((key) => manifest[key].isEntry === true)
  if (entry === undefined) throw new Error("manifest has no entry chunk (isEntry: true)")
  return entry
}

export const initialGraph = (manifest, entryKey = findEntryKey(manifest)) => {
  const visited = new Set()
  const queue = [entryKey]
  while (queue.length > 0) {
    const key = queue.shift()
    const chunk = manifest[key]
    if (chunk === undefined) {
      throw new Error(`manifest is missing statically imported chunk "${key}"`)
    }
    if (visited.has(key)) continue
    visited.add(key)
    const imports = Array.isArray(chunk.imports) ? chunk.imports : []
    for (const imported of imports) queue.push(imported)
  }
  return [...visited]
}

export const initialJsBytes = (manifest, options = {}) => {
  const distDir = options.distDir ?? DIST_DIR
  const readFile = options.readFile ?? ((file) => readFileSync(join(distDir, file)))
  const entryKey = options.entryKey ?? findEntryKey(manifest)
  let total = 0
  for (const key of initialGraph(manifest, entryKey)) {
    const chunk = manifest[key]
    const file = chunk.file
    if (typeof file !== "string") throw new Error(`manifest chunk "${key}" has no file`)
    if (!file.endsWith(".js")) continue
    total += gzipSync(readFile(file)).length
  }
  return total
}

export const checkInitialJs = (manifest, options = {}) => {
  const budget = options.budget ?? JS_BUDGET_BYTES
  const bytes = initialJsBytes(manifest, options)
  if (bytes > budget) {
    throw new Error(
      `initial JS graph is ${formatKb(bytes)} gzip, over the ${formatKb(budget)} budget (${bytes} > ${budget} bytes)`,
    )
  }
  return { bytes, budget }
}

export const checkCss = (files, options = {}) => {
  const budget = options.budget ?? CSS_BUDGET_BYTES
  const readFile = options.readFile ?? ((file) => readFileSync(file))
  const sizes = files.map((file) => ({ file, bytes: gzipSync(readFile(file)).length }))
  const bytes = sizes.reduce((sum, entry) => sum + entry.bytes, 0)
  if (bytes > budget) {
    throw new Error(
      `emitted CSS is ${formatKb(bytes)} gzip, over the ${formatKb(budget)} budget (${bytes} > ${budget} bytes)`,
    )
  }
  return { bytes, budget, count: sizes.length }
}

export const checkFonts = (files, options = {}) => {
  const budget = options.budget ?? FONT_BUDGET_BYTES
  const expectedCount = options.count ?? FONT_COUNT
  if (files.length !== expectedCount) {
    throw new Error(
      `expected exactly ${expectedCount} self-hosted woff2 files, found ${files.length} (${files.map((file) => basename(file)).join(", ") || "none"})`,
    )
  }
  const readFile = options.readFile ?? ((file) => readFileSync(file))
  const bytes = files.reduce((sum, file) => sum + gzipSync(readFile(file)).length, 0)
  if (bytes > budget) {
    throw new Error(
      `self-hosted fonts are ${formatKb(bytes)} gzip, over the ${formatKb(budget)} budget (${bytes} > ${budget} bytes)`,
    )
  }
  return { bytes, budget, count: files.length }
}

export const checkGalleryAbsent = (files, options = {}) => {
  const sentinel = options.sentinel ?? GALLERY_SENTINEL
  const readFile = options.readFile ?? ((file) => readFileSync(file))
  const offenders = files.filter((file) => readFile(file).toString("utf8").includes(sentinel))
  if (offenders.length > 0) {
    throw new Error(
      `the DEV gallery sentinel "${sentinel}" is present in emitted JS: ${offenders.map((file) => basename(file)).join(", ")}`,
    )
  }
  return { files: files.length, sentinel }
}

export const collectCss = (distDir = DIST_DIR) =>
  walkFiles(distDir).filter((file) => file.endsWith(".css"))

export const collectEmittedJs = (distDir = DIST_DIR) =>
  walkFiles(distDir).filter((file) => file.endsWith(".js"))

export const collectFonts = (webRoot = WEB_ROOT) => {
  for (const relativeDir of FONT_SEARCH_DIRS) {
    const files = walkFiles(resolve(webRoot, relativeDir)).filter((file) => file.endsWith(".woff2"))
    if (files.length > 0) return files
  }
  return []
}

export const runChecks = (options = {}) => {
  const distDir = options.distDir ?? DIST_DIR
  const webRoot = options.webRoot ?? WEB_ROOT
  const manifestPath = join(distDir, ".vite/manifest.json")
  if (!existsSync(manifestPath)) {
    throw new Error(`missing ${manifestPath}: run "pnpm --filter @intentra/web build" first`)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  const js = checkInitialJs(manifest, { ...options, distDir })
  const css = checkCss(collectCss(distDir))
  const fonts = checkFonts(collectFonts(webRoot))
  const gallery = checkGalleryAbsent(collectEmittedJs(distDir))
  return { manifestPath, js, css, fonts, gallery }
}

const main = () => {
  try {
    const result = runChecks()
    process.stdout.write(
      `budget ok: initial JS ${formatKb(result.js.bytes)} gzip (<= ${formatKb(result.js.budget)}), ` +
        `CSS ${formatKb(result.css.bytes)} gzip (<= ${formatKb(result.css.budget)}), ` +
        `${result.fonts.count} woff2 ${formatKb(result.fonts.bytes)} (<= ${formatKb(result.fonts.budget)}), ` +
        `gallery sentinel absent from ${result.gallery.files} emitted JS files\n`,
    )
  } catch (error) {
    process.stderr.write(`budget failed: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}

const invokedPath = process.argv[1]
if (invokedPath !== undefined && resolve(invokedPath) === SCRIPT_PATH) main()
