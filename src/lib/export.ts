import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

export interface ExportColumn {
  key: string
  header: string
  format?: (value: unknown, row: Record<string, unknown>) => string
}

export type ExportFormat = 'csv' | 'xlsx' | 'pdf'

function cell(c: ExportColumn, row: Record<string, unknown>): string {
  const v = row[c.key]
  if (c.format) return c.format(v, row)
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Exports rows (already filtered as on screen) to CSV, XLSX or PDF. */
export function exportRows(rows: Record<string, unknown>[], columns: ExportColumn[], format: ExportFormat, name: string, subtitle?: string): void {
  const stamp = new Date().toISOString().slice(0, 10)
  const file = `${name.replace(/\s+/g, '_')}_${stamp}`
  const matrix = rows.map((r) => columns.map((c) => cell(c, r)))
  if (format === 'csv') {
    const csv = Papa.unparse({ fields: columns.map((c) => c.header), data: matrix })
    download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), `${file}.csv`)
  } else if (format === 'xlsx') {
    const ws = XLSX.utils.aoa_to_sheet([columns.map((c) => c.header), ...matrix])
    ws['!cols'] = columns.map((c) => ({ wch: Math.min(40, Math.max(10, c.header.length + 2)) }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31))
    XLSX.writeFile(wb, `${file}.xlsx`)
  } else {
    const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
    doc.setFontSize(14)
    doc.text(name, 40, 40)
    if (subtitle) {
      doc.setFontSize(9)
      doc.text(subtitle, 40, 56)
    }
    autoTable(doc, { head: [columns.map((c) => c.header)], body: matrix, startY: subtitle ? 66 : 54, styles: { fontSize: 8 }, headStyles: { fillColor: [15, 118, 110] } })
    doc.save(`${file}.pdf`)
  }
}

/** Builds an import template (headers + one example row). */
export function downloadTemplate(name: string, headers: string[], example: string[], format: 'csv' | 'xlsx'): void {
  if (format === 'csv') {
    download(new Blob(['﻿' + Papa.unparse({ fields: headers, data: [example] })], { type: 'text/csv' }), `${name}_template.csv`)
  } else {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, example]), 'Template')
    XLSX.writeFile(wb, `${name}_template.xlsx`)
  }
}

/** Reads a CSV or XLSX file into objects keyed by header. */
export async function readSpreadsheet(file: File): Promise<Record<string, string>[]> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text()
    const res = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() })
    return res.data
  }
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  return XLSX.utils.sheet_to_json<Record<string, string>>(ws, { raw: false, defval: '' })
}

export { download as downloadBlob }
