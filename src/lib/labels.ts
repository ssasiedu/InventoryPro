/** Code 128 (set B) barcodes as SVG, and a printable label sheet for products / GRNs. No external dependency. */
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]

export function code128Svg(text: string, height = 48): string {
  const chars = [...text].map((c) => c.charCodeAt(0) - 32)
  if (chars.some((v) => v < 0 || v > 94)) throw new Error('Barcode text must be printable ASCII')
  const codes = [104, ...chars]
  const check = codes.reduce((sum, v, i) => sum + v * (i === 0 ? 1 : i), 0) % 103
  const all = [...codes, check, 106]
  let x = 10
  const bars: string[] = []
  for (const code of all) {
    const p = PATTERNS[code]
    for (let i = 0; i < p.length; i++) {
      const w = Number(p[i])
      if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w}" height="${height}"/>`)
      x += w
    }
  }
  const width = x + 10
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + 14}" width="${width * 1.5}" height="${(height + 14) * 1.5}"><g fill="#000">${bars.join('')}</g><text x="${width / 2}" y="${height + 12}" font-family="monospace" font-size="11" text-anchor="middle">${escapeXml(text)}</text></svg>`
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] as string)
}

export interface Label { code: string; name: string; price?: string | null; copies?: number }

/** Opens a print window with a grid of labels (shelf labels 3 per row on A4, or one per 58 mm roll label). */
export function printLabels(labels: Label[], layout: 'a4' | 'roll' = 'a4', company = ''): void {
  const items = labels.flatMap((l) => Array.from({ length: Math.max(1, l.copies ?? 1) }, () => l))
  const cell = (l: Label) => `<div class="label"><div class="co">${escapeXml(company)}</div><div class="name">${escapeXml(l.name)}</div>${l.price ? `<div class="price">${escapeXml(l.price)}</div>` : ''}${code128Svg(l.code, 40)}</div>`
  const css = layout === 'a4'
    ? '@page{size:A4;margin:8mm}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}.label{border:1px dashed #bbb;padding:3mm;height:32mm;overflow:hidden}'
    : '@page{size:58mm 40mm;margin:2mm}.grid{display:block}.label{page-break-after:always;height:36mm}'
  const w = window.open('', '_blank', 'noopener,width=800,height=900')
  if (!w) return
  w.document.write(`<!doctype html><html><head><title>Labels</title><style>body{font-family:system-ui,sans-serif;margin:0}${css}.co{font-size:8px;color:#555}.name{font-size:11px;font-weight:600;line-height:1.2;max-height:2.4em;overflow:hidden}.price{font-size:16px;font-weight:700}svg{max-width:100%;height:auto}</style></head><body><div class="grid">${items.map(cell).join('')}</div><script>window.onload=()=>{window.print()}</script></body></html>`)
  w.document.close()
}
