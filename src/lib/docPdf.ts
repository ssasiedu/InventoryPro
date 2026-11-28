import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import QRCode from 'qrcode'
import type { PrintDoc } from '@/components/ui/PrintLayout'
import { formatAmount, toPesewas } from './money'
import { formatDate } from './format'

/** Builds a shareable A4 PDF of a document (invoice, proforma, receipt, statement, waybill). */
export async function documentPdf(doc: PrintDoc, withTax: boolean): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
  const m = (v: string | number | undefined | null) => (v === undefined || v === null ? '' : formatAmount(toPesewas(v)))
  pdf.setFontSize(16).setFont('helvetica', 'bold').text(doc.company.name, 40, 50)
  pdf.setFontSize(9).setFont('helvetica', 'normal')
  const head = [doc.branch?.name && `${doc.branch.name}${doc.branch.address ? ' – ' + doc.branch.address : ''}`, doc.branch?.phone ?? doc.company.phone, doc.company.tin && `TIN: ${doc.company.tin}`]
    .filter(Boolean) as string[]
  head.forEach((l, i) => pdf.text(l, 40, 66 + i * 12))
  pdf.setFontSize(14).setFont('helvetica', 'bold').text(doc.title.toUpperCase(), 555, 50, { align: 'right' })
  pdf.setFontSize(9).setFont('helvetica', 'normal')
  ;[`No: ${doc.docNo}`, `Date: ${formatDate(doc.date)}`, doc.dueDate ? `Due: ${formatDate(doc.dueDate)}` : '', ...(doc.extraMeta ?? []).map((x) => `${x.label}: ${x.value}`)]
    .filter(Boolean)
    .forEach((l, i) => pdf.text(l, 555, 66 + i * 12, { align: 'right' }))
  let y = 120
  if (doc.party) {
    pdf.setFont('helvetica', 'bold').text(`${doc.party.label}: ${doc.party.name}`, 40, y)
    pdf.setFont('helvetica', 'normal')
    ;[doc.party.address, doc.party.phone, doc.party.tin && `TIN: ${doc.party.tin}`].filter(Boolean).forEach((l) => {
      y += 12
      pdf.text(String(l), 40, y)
    })
    y += 16
  }
  if (doc.lines?.length) {
    autoTable(pdf, {
      startY: y,
      head: [['Item', 'Qty', 'Unit price', 'Amount']],
      body: doc.lines.map((l) => [l.description + (l.serials?.length ? `\nS/N: ${l.serials.join(', ')}` : ''), String(l.qty ?? ''), m(l.unitPrice), m(l.amount)]),
      styles: { fontSize: 9 },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
      headStyles: { fillColor: [30, 41, 59] },
    })
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12
  }
  if (doc.totals) {
    const rows: [string, string][] = []
    const taxes = (doc.totals.taxes ?? []).filter((t) => toPesewas(t.amount) !== 0n)
    if (withTax && !doc.taxExemptCert) {
      if (doc.totals.subtotal !== undefined) rows.push(['Subtotal', m(doc.totals.subtotal)])
      if (doc.totals.discount !== undefined && toPesewas(doc.totals.discount) !== 0n) rows.push(['Discount', `-${m(doc.totals.discount)}`])
      if (doc.totals.taxable !== undefined) rows.push(['Taxable amount', m(doc.totals.taxable)])
      taxes.forEach((t) => rows.push([`${t.name} (${(Number(t.rate) * 100).toFixed(1)}%)`, m(t.amount)]))
    }
    rows.push(['TOTAL (GH₵)', m(doc.totals.grandTotal)])
    if (doc.totals.paid !== undefined) rows.push(['Paid', m(doc.totals.paid)])
    if (doc.totals.balance !== undefined) rows.push(['Balance due', m(doc.totals.balance)])
    autoTable(pdf, { startY: y, body: rows, theme: 'plain', margin: { left: 340 }, styles: { fontSize: 10 }, columnStyles: { 1: { halign: 'right' } } })
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
    if (doc.taxExemptCert) pdf.setFont('helvetica', 'bold').text(`Tax exempt – Cert. No. ${doc.taxExemptCert}`, 340, y)
    else if (!withTax && taxes.length) pdf.text('Prices include taxes (VAT, NHIL, GETFund).', 340, y)
    y += 20
  }
  pdf.setFont('helvetica', 'normal').setFontSize(8)
  ;[doc.company.bank, doc.company.momo, doc.terms && `Terms: ${doc.terms}`, doc.footer].filter(Boolean).forEach((l) => {
    pdf.text(String(l), 40, y, { maxWidth: 380 })
    y += 12
  })
  if (doc.qrValue) {
    const png = await QRCode.toDataURL(doc.qrValue, { width: 200, margin: 0 })
    pdf.addImage(png, 'PNG', 475, Math.min(y - 40, 740), 80, 80)
  }
  return pdf.output('blob')
}
