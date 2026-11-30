import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

export const PRECACHE_BUDGET = 2097152

export const SHELL_URLS = [
  "/index.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/intentra-512.png",
  "/fonts/inter-latin.woff2",
  "/fonts/inter-cyrillic.woff2",
  "/fonts/jetbrains-mono-latin.woff2",
  "/fonts/jetbrains-mono-cyrillic.woff2",
]

const manifestUrls = (manifest) => {
  const urls = new Set()
  for (const entry of Object.values(manifest)) {
    const record = typeof entry === "object" && entry !== null ? entry : {}
    for (const key of ["file", "css", "assets"]) {
      const value = record[key]
      if (typeof value === "string") urls.add(`/${value}`)
      if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item === "string") urls.add(`/${item}`)
        }
      }
    }
  }
  return urls
}

export const collectPrecache = (manifest) =>
  [...new Set([...manifestUrls(manifest), ...SHELL_URLS])].sort()

export const buildIdFor = (precache) =>
  createHash("sha256").update(precache.join("\n")).digest("hex").slice(0, 12)

export const buildWorker = ({ source, manifest, budget = PRECACHE_BUDGET, sizes }) => {
  const precache = collectPrecache(manifest)
  const buildId = buildIdFor(precache)
  const bytes = precache.reduce((total, url) => total + sizes(url), 0)
  if (bytes > budget) {
    throw new Error(`precache exceeds ${budget} bytes: ${bytes}`)
  }
  const generated = source
    .replace("/* __PRECACHE__ */ []", JSON.stringify(precache))
    .replace('/* __BUILD_ID__ */ "dev"', JSON.stringify(buildId))
  if (generated.includes("__PRECACHE__") || generated.includes("__BUILD_ID__")) {
    throw new Error("sw.js is missing the precache or build-id marker")
  }
  return { source: generated, precache, buildId, bytes }
}

const readSizes = (distDir) => (url) => {
  const file = join(distDir, url.slice(1))
  return existsSync(file) ? statSync(file).size : 0
}

const main = () => {
  const distDir = join(process.cwd(), "dist")
  const manifestPath = join(distDir, ".vite/manifest.json")
  for (const path of [manifestPath, join(distDir, "index.html")]) {
    if (!existsSync(path)) throw new Error(`missing build output: ${path}`)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  const source = readFileSync(join(process.cwd(), "public/sw.js"), "utf8")
  const built = buildWorker({ source, manifest, sizes: readSizes(distDir) })
  writeFileSync(join(distDir, "sw.js"), built.source)
  console.log(
    `precache: ${built.precache.length} urls, ${built.bytes} bytes, build ${built.buildId}`,
  )
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
