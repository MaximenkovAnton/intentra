import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { relative, resolve } from "node:path"
import { describe, expect, it, vi } from "vitest"

const webRoot = process.cwd()
const indexHtml = readFileSync(resolve(webRoot, "index.html"), "utf8")
const nginxPath = resolve(webRoot, "../../infra/compose/nginx.conf")
const nginxConf = readFileSync(nginxPath, "utf8")

const inlinePattern = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
const inlineScripts = [...indexHtml.matchAll(inlinePattern)].map((match) => match[1] ?? "")
const bootstrapScript = inlineScripts[0] ?? ""

const executeBootstrap = new Function(bootstrapScript) as () => void

const walk = (directory: string): string[] => {
  const files: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = resolve(directory, entry.name)
    if (entry.isDirectory()) files.push(...walk(fullPath))
    else files.push(fullPath)
  }
  return files
}

const runBootstrap = (stored: string | null, systemDark: boolean): string | null => {
  window.localStorage.clear()
  if (stored !== null) window.localStorage.setItem("intentra.theme", stored)
  vi.stubGlobal("matchMedia", () => ({
    matches: systemDark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  document.documentElement.removeAttribute("data-theme")
  executeBootstrap()
  return document.documentElement.getAttribute("data-theme")
}

describe("theme bootstrap", () => {
  it("bootstraps the stored mode before paint and matches the deployed CSP hash", () => {
    expect(inlineScripts).toHaveLength(1)
    expect(bootstrapScript).toContain("dataset.theme")
    expect(bootstrapScript).toContain("intentra.theme")
    expect(bootstrapScript).toContain('"light"')
    expect(bootstrapScript).toContain('"dark"')
    expect(bootstrapScript).toContain('"system"')
    expect(bootstrapScript).toContain("(prefers-color-scheme: dark)")

    expect(runBootstrap(null, false)).toBe("dark")
    expect(runBootstrap(null, true)).toBe("dark")
    expect(runBootstrap("light", true)).toBe("light")
    expect(runBootstrap("dark", false)).toBe("dark")
    expect(runBootstrap("system", true)).toBe("dark")
    expect(runBootstrap("system", false)).toBe("light")

    const expectedHash = `sha256-${createHash("sha256").update(bootstrapScript).digest("base64")}`
    const scriptSrc = /script-src\s+([^;]+);/.exec(nginxConf)?.[1] ?? ""
    expect(scriptSrc).toContain(`'${expectedHash}'`)
    expect(scriptSrc).not.toContain("'unsafe-inline'")
    expect(nginxPath).toContain("infra/compose/nginx.conf")

    expect(indexHtml).toContain('id="root"')
    expect(indexHtml).toContain('src="/src/main.tsx"')

    const sourceFiles = walk(resolve(webRoot, "src")).filter(
      (file) => /\.(ts|tsx)$/.test(file) && !/\.test\.(ts|tsx)$/.test(file),
    )
    const postMountWriters = sourceFiles.filter((file) =>
      readFileSync(file, "utf8").includes("dataset.theme ="),
    )
    expect(postMountWriters.map((file) => relative(webRoot, file))).toEqual(["src/theme/theme.ts"])
  })
})
