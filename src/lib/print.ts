/** Print helpers: A4, POS thermal 80 mm and 58 mm via @page sizes (see index.css). */
export type PrintFormat = 'a4' | 'pos80' | 'pos58'
export type PrintLayoutKind = 'with_tax' | 'without_tax'

export function printNow(format: PrintFormat): void {
  const body = document.body
  body.dataset.print = format
  const style = document.createElement('style')
  style.id = 'print-page-size'
  style.textContent = format === 'a4' ? '@page { size: A4; margin: 12mm; }' : format === 'pos80' ? '@page { size: 80mm auto; margin: 3mm; }' : '@page { size: 58mm auto; margin: 2mm; }'
  document.getElementById('print-page-size')?.remove()
  document.head.appendChild(style)
  window.setTimeout(() => {
    window.print()
    delete body.dataset.print
  }, 50)
}

export function rememberPrintDefault(docType: string, branchId: string | null, format: PrintFormat, layout: PrintLayoutKind): void {
  localStorage.setItem(`print:${docType}:${branchId ?? 'all'}`, JSON.stringify({ format, layout }))
}

export function printDefault(docType: string, branchId: string | null, fallback: { format: PrintFormat; layout: PrintLayoutKind }) {
  try {
    const v = localStorage.getItem(`print:${docType}:${branchId ?? 'all'}`)
    return v ? (JSON.parse(v) as { format: PrintFormat; layout: PrintLayoutKind }) : fallback
  } catch {
    return fallback
  }
}
