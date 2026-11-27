import { randomBytes } from "node:crypto"
import { gzipSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import {
  BUDGET_PATHS,
  checkCss,
  checkFonts,
  checkGalleryAbsent,
  checkInitialJs,
  findEntryKey,
  GALLERY_SENTINEL,
  initialGraph,
  initialJsBytes,
  JS_BUDGET_BYTES,
} from "./check-budget.mjs"

const gzipSize = (bytes) => gzipSync(bytes).length

const fixture = (files) => {
  const lookup = new Map(Object.entries(files))
  return (file) => {
    const bytes = lookup.get(file)
    if (bytes === undefined) throw new Error(`fixture has no file ${file}`)
    return bytes
  }
}

const manifest = {
  "index.html": {
    file: "assets/entry.js",
    isEntry: true,
    imports: ["_shared.js"],
    dynamicImports: ["src/pages/DesignGalleryPage.tsx"],
  },
  "_shared.js": { file: "assets/shared.js", imports: ["_vendor.js"] },
  "_vendor.js": { file: "assets/vendor.js" },
  "src/pages/DesignGalleryPage.tsx": { file: "assets/gallery.js", isDynamicEntry: true },
}

const manifestFiles = {
  "assets/entry.js": Buffer.alloc(120, 1),
  "assets/shared.js": Buffer.alloc(64, 2),
  "assets/vendor.js": Buffer.alloc(240, 3),
  "assets/gallery.js": Buffer.alloc(4096, 4),
}

describe("production bundle budget", () => {
  it("asserts the contracted 180 KB JS budget on the built manifest", () => {
    expect(JS_BUDGET_BYTES).toBe(184320)
    expect(JS_BUDGET_BYTES / 1024).toBe(180)
    expect(BUDGET_PATHS.manifest).toContain(".vite/manifest.json")
  })

  it("counts only static imports from the entry", () => {
    const readFile = fixture(manifestFiles)
    expect(findEntryKey(manifest)).toBe("index.html")
    expect(initialGraph(manifest)).toEqual(["index.html", "_shared.js", "_vendor.js"])
    expect(initialGraph(manifest)).not.toContain("src/pages/DesignGalleryPage.tsx")
    const expected =
      gzipSize(manifestFiles["assets/entry.js"]) +
      gzipSize(manifestFiles["assets/shared.js"]) +
      gzipSize(manifestFiles["assets/vendor.js"])
    expect(initialJsBytes(manifest, { readFile })).toBe(expected)
  })

  it("sums recursive static imports", () => {
    const deep = {
      "index.html": { file: "entry.js", isEntry: true, imports: ["a.js"] },
      "a.js": { file: "a.js", imports: ["b.js"] },
      "b.js": { file: "b.js", imports: ["c.js"] },
      "c.js": { file: "c.js" },
    }
    const files = {
      "entry.js": Buffer.alloc(40, 1),
      "a.js": Buffer.alloc(50, 2),
      "b.js": Buffer.alloc(60, 3),
      "c.js": Buffer.alloc(70, 4),
    }
    const readFile = fixture(files)
    expect(initialGraph(deep)).toEqual(["index.html", "a.js", "b.js", "c.js"])
    expect(initialJsBytes(deep, { readFile })).toBe(
      gzipSize(files["entry.js"]) +
        gzipSize(files["a.js"]) +
        gzipSize(files["b.js"]) +
        gzipSize(files["c.js"]),
    )
  })

  it("rejects a manifest with a missing static chunk", () => {
    const broken = {
      "index.html": { file: "entry.js", isEntry: true, imports: ["_missing.js"] },
    }
    const readFile = fixture({ "entry.js": Buffer.alloc(10, 1) })
    expect(() => initialJsBytes(broken, { readFile })).toThrow(/missing statically imported chunk "_missing\.js"/)
  })

  it("rejects a manifest without an entry chunk", () => {
    expect(() => findEntryKey({ "vendor.js": { file: "vendor.js" } })).toThrow(/isEntry/)
  })

  it("rejects an over-budget initial graph", () => {
    const heavy = { "index.html": { file: "entry.js", isEntry: true } }
    const readFile = fixture({ "entry.js": randomBytes(200000) })
    expect(initialJsBytes(heavy, { readFile })).toBeGreaterThan(JS_BUDGET_BYTES)
    expect(() => checkInitialJs(heavy, { readFile })).toThrow(/over the/)
  })

  it("rejects the gallery sentinel in an emitted chunk", () => {
    const withSentinel = () => Buffer.from(`const marker = "${GALLERY_SENTINEL}"`)
    const clean = () => Buffer.from("export const app = 1")
    expect(() => checkGalleryAbsent(["assets/entry.js"], { readFile: withSentinel })).toThrow(
      /data-design-gallery/,
    )
    expect(checkGalleryAbsent(["assets/entry.js"], { readFile: clean })).toEqual({
      files: 1,
      sentinel: GALLERY_SENTINEL,
    })
  })

  it("enforces the CSS and font budgets", () => {
    const small = Buffer.alloc(64, 1)
    expect(checkCss(["a.css"], { readFile: () => small })).toMatchObject({ count: 1 })
    expect(() => checkCss(["a.css"], { readFile: () => randomBytes(40000) })).toThrow(/CSS/)
    expect(() => checkFonts(["a.woff2"], { readFile: () => small })).toThrow(/expected exactly 4/)
    const four = ["a.woff2", "b.woff2", "c.woff2", "d.woff2"]
    expect(checkFonts(four, { readFile: () => small })).toMatchObject({ count: 4 })
    expect(() => checkFonts(four, { readFile: () => randomBytes(200000) })).toThrow(/fonts/)
  })
})
