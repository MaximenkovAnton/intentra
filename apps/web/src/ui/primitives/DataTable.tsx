import type { ReactNode } from "react"

export type DataTableProps = {
  caption: string
  columns: { key: string; label: string; priority?: "primary" | "secondary" }[]
  rows: Record<string, ReactNode>[]
  getRowKey?: (row: Record<string, ReactNode>, index: number) => string
  className?: string
}

export const DataTable = ({ caption, columns, rows, getRowKey, className }: DataTableProps) => (
  <table className={className === undefined ? "p-table" : `p-table ${className}`}>
    <caption>{caption}</caption>
    <thead>
      <tr>
        {columns.map((column) => (
          <th key={column.key} scope="col" data-priority={column.priority}>
            {column.label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((row, index) => (
        <tr key={getRowKey === undefined ? String(index) : getRowKey(row, index)}>
          {columns.map((column) => (
            <td key={column.key} data-label={column.label} data-priority={column.priority}>
              {row[column.key]}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
)
