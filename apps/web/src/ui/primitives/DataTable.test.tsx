import { render, screen, cleanup } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { DataTable } from "./DataTable"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")
const originalWidth = window.innerWidth

const setWidth = (value: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value })
}

const rows = [
  { name: "Ada Lovelace", role: "Владелец", status: "Онлайн" },
  { name: "Alan Turing", role: "Редактор", status: "Офлайн" },
]

const columns = [
  { key: "name", label: "Имя" },
  { key: "role", label: "Роль" },
  { key: "status", label: "Статус" },
]

const renderTable = () =>
  render(<DataTable caption="Участники проекта" columns={columns} rows={rows} />)

const expectOneSemanticTable = () => {
  const tables = screen.getAllByRole("table")
  expect(tables).toHaveLength(1)
  const table = tables[0]
  expect(table).toHaveClass("p-table")
  const caption = table?.querySelector("caption")
  expect(caption).toHaveTextContent("Участники проекта")
  const headers = screen.getAllByRole("columnheader")
  expect(headers).toHaveLength(3)
  for (const header of headers) {
    expect(header).toHaveAttribute("scope", "col")
  }
  const cells = screen.getAllByRole("cell")
  expect(cells).toHaveLength(6)
  expect(cells.map((cell) => cell.getAttribute("data-label"))).toEqual([
    "Имя",
    "Роль",
    "Статус",
    "Имя",
    "Роль",
    "Статус",
  ])
  expect(table?.querySelector('[role="list"]')).toBeNull()
  for (const row of screen.getAllByRole("row")) {
    expect(row).not.toHaveAttribute("tabindex")
    expect(row).not.toHaveAttribute("onclick")
    expect(row).not.toHaveAttribute("role")
  }
}

afterEach(() => {
  cleanup()
  setWidth(originalWidth)
})

describe("keeps one semantic table at both widths", () => {
  it("keeps one semantic table at both widths", () => {
    setWidth(1200)
    const wide = renderTable()
    expectOneSemanticTable()
    wide.unmount()
    setWidth(390)
    renderTable()
    expectOneSemanticTable()
  })

  it("drops the header only visually below 768 px", () => {
    expect(primitivesCss).toContain("@media (max-width: 767px)")
    const start = primitivesCss.indexOf("@media (max-width: 767px)")
    const mobile = primitivesCss.slice(start)
    const ruleStart = mobile.indexOf(".p-table thead")
    expect(ruleStart).toBeGreaterThan(0)
    const rule = mobile.slice(ruleStart, mobile.indexOf("}", ruleStart))
    expect(rule).toContain("position: absolute")
    expect(rule).toContain("clip-path: inset(50%)")
    expect(rule).toContain("overflow: hidden")
  })

  it("renders one table for every row set", () => {
    render(
      <DataTable
        caption="Раннеры"
        columns={columns}
        rows={[{ name: "Only", role: "Владелец", status: "Онлайн" }]}
        getRowKey={(row) => String(row.name)}
      />,
    )
    expect(screen.getAllByRole("table")).toHaveLength(1)
    expect(screen.getAllByRole("row")).toHaveLength(2)
  })
})
