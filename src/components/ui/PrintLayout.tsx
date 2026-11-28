import type { ReactNode } from 'react'
import { formatAmount, toPesewas, divRound, type Pesewas } from '@/lib/money'
import { formatDate } from '@/lib/format'
import { publicImageUrl } from '@/lib/storage'
import type { PrintFormat, PrintLayoutKind } from '@/lib/print'
import { QrCode } from './QrCode'
import { cn } from './cn'

export interface PrintLine {
  description: string
  qty?: string | number | null
  unitPrice?: string | number | null
  /** ex-tax amount after discounts (what tax is charged on) */
  amount: string | number
  serials?: string[]
  note?: string
}

export interface PrintTax {
  code: string
  name: string
  rate: string | number
  amount: string | number
}

export interface PrintDoc {
  title: string // "Tax Invoice", "Proforma Invoice", "Official Receipt", "Waybill" …
  docNo: string
  date: string
  dueDate?: string | null
  extraMeta?: { label: string; value: string }[]
  company: { name: string; tin?: string | null; logo?: string | null; address?: string | null; phone?: string | null; email?: string | null; bank?: string | null; momo?: string | null }
  branch?: { name: string; address?: string | null; phone?: string | null } | null
  party?: { label: string; name: string; tin?: string | null; address?: string | null; phone?: string | null } | null
  lines?: PrintLine[]
  totals?: {
    subtotal?: string | number
    discount?: string | number
    taxable?: string | number
    taxes?: PrintTax[]
    grandTotal: string | number
    paid?: string | number
    balance?: string | number
  }
  taxExemptCert?: string | null
  qrValue?: string | null
  terms?: string | null
  footer?: string | null
  watermark?: string | null
  signatures?: string[]
  children?: ReactNode
}

/** Splits tax across lines in proportion to their taxable amount, so "without tax breakdown" can show tax-inclusive lines. */
function inclusiveLineAmounts(lines: PrintLine[], taxTotal: Pesewas): Pesewas[] {
  const amounts = lines.map((l) => toPesewas(l.amount))
  const base = amounts.reduce((a, b) => a + b, 0n)
  let spread = 0n
  return amounts.map((a, i) => {
    const share = i === amounts.length - 1 ? taxTotal - spread : base === 0n ? 0n : divRound(taxTotal * a, base)
    spread += share
    return a + share
  })
}

export function PrintLayout({ doc, format, layout }: { doc: PrintDoc; format: PrintFormat; layout: PrintLayoutKind }) {
  const pos = format !== 'a4'
  const taxes = doc.totals?.taxes?.filter((t) => toPesewas(t.amount) !== 0n) ?? []
  const taxTotal = taxes.reduce((a, t) => a + toPesewas(t.amount), 0n)
  const showBreakdown = layout === 'with_tax' && !doc.taxExemptCert
  const incl = doc.lines && !showBreakdown && taxTotal > 0n ? inclusiveLineAmounts(doc.lines, taxTotal) : null
  const money = (v: string | number | Pesewas | undefined | null) => (v === undefined || v === null ? '' : formatAmount(toPesewas(v)))

  return (
    <div className={cn('print-area hidden bg-white p-2 text-black', pos ? 'font-mono' : '')}>
      {doc.watermark && <div className="watermark">{doc.watermark}</div>}
      {/* header */}
      <div className={cn(pos ? 'text-center' : 'flex items-start justify-between gap-4')}>
        <div className={cn(pos && 'flex flex-col items-center')}>
          {doc.company.logo && <img src={publicImageUrl(doc.company.logo, 'branding')} alt="" className={pos ? 'mb-1 h-10' : 'mb-2 h-14'} />}
          <div className={pos ? 'text-sm font-bold' : 'text-lg font-bold'}>{doc.company.name}</div>
          {doc.branch && <div>{doc.branch.name}{doc.branch.address ? ` – ${doc.branch.address}` : ''}</div>}
          <div>{[doc.branch?.phone ?? doc.company.phone, doc.company.email].filter(Boolean).join(' · ')}</div>
          {doc.company.tin && <div>TIN: {doc.company.tin}</div>}
        </div>
        <div className={pos ? 'mt-2 border-y border-dashed border-black py-1' : 'text-right'}>
          <div className={pos ? 'font-bold' : 'text-xl font-bold uppercase'}>{doc.title}</div>
          <div>No: {doc.docNo}</div>
          <div>Date: {formatDate(doc.date)}</div>
          {doc.dueDate && <div>Due: {formatDate(doc.dueDate)}</div>}
          {doc.extraMeta?.map((m) => <div key={m.label}>{m.label}: {m.value}</div>)}
        </div>
      </div>

      {doc.party && (
        <div className={cn('my-2', !pos && 'rounded border border-black/20 p-2')}>
          <div className="text-xs uppercase">{doc.party.label}</div>
          <div className="font-semibold">{doc.party.name}</div>
          {doc.party.address && <div>{doc.party.address}</div>}
          {doc.party.phone && <div>{doc.party.phone}</div>}
          {doc.party.tin && <div>TIN: {doc.party.tin}</div>}
        </div>
      )}

      {doc.lines && doc.lines.length > 0 && (
        <table className="my-2 w-full border-collapse">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1">Item</th>
              <th className="py-1 text-right">Qty</th>
              {!pos && <th className="py-1 text-right">Unit</th>}
              <th className="py-1 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l, i) => (
              <tr key={i} className="border-b border-black/10 align-top">
                <td className="py-1">
                  {l.description}
                  {l.serials && l.serials.length > 0 && <div className="text-[10px]">S/N: {l.serials.join(', ')}</div>}
                  {l.note && <div className="text-[10px]">{l.note}</div>}
                </td>
                <td className="py-1 text-right">{l.qty ?? ''}</td>
                {!pos && <td className="py-1 text-right">{l.unitPrice !== undefined && l.unitPrice !== null ? money(l.unitPrice) : ''}</td>}
                <td className="py-1 text-right">{incl ? formatAmount(incl[i]) : money(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {doc.totals && (
        <div className={cn('ml-auto', pos ? 'w-full' : 'w-72')}>
          {showBreakdown ? (
            <>
              {doc.totals.subtotal !== undefined && <Row label="Subtotal" value={money(doc.totals.subtotal)} />}
              {doc.totals.discount !== undefined && toPesewas(doc.totals.discount) !== 0n && <Row label="Discount" value={`-${money(doc.totals.discount)}`} />}
              {doc.totals.taxable !== undefined && <Row label="Taxable amount" value={money(doc.totals.taxable)} />}
              {taxes.map((t) => <Row key={t.code} label={`${t.name} (${(Number(t.rate) * 100).toFixed(1)}%)`} value={money(t.amount)} />)}
            </>
          ) : (
            doc.totals.discount !== undefined && toPesewas(doc.totals.discount) !== 0n && <Row label="Discount (included)" value={`-${money(doc.totals.discount)}`} />
          )}
          <Row label="TOTAL (GH₵)" value={money(doc.totals.grandTotal)} bold />
          {doc.totals.paid !== undefined && <Row label="Paid" value={money(doc.totals.paid)} />}
          {doc.totals.balance !== undefined && <Row label="Balance due" value={money(doc.totals.balance)} bold />}
          {doc.taxExemptCert && <div className="mt-1 text-xs font-semibold">Tax exempt – Cert. No. {doc.taxExemptCert}</div>}
          {!showBreakdown && !doc.taxExemptCert && taxTotal > 0n && <div className="mt-1 text-xs">Prices include taxes (VAT, NHIL, GETFund).</div>}
        </div>
      )}

      {showBreakdown && taxes.length > 0 && !pos && (
        <div className="mt-3 text-xs">
          <div className="font-semibold">Tax summary</div>
          {taxes.map((t) => <span key={t.code} className="mr-4">{t.name}: {money(t.amount)}</span>)}
          <span>Total tax: {formatAmount(taxTotal)}</span>
        </div>
      )}

      {doc.children}

      <div className={cn('mt-4 gap-4 text-xs', pos ? 'text-center' : 'flex items-end justify-between')}>
        <div className="space-y-1">
          {(doc.company.bank || doc.company.momo) && (
            <div>
              <div className="font-semibold">Payment details</div>
              {doc.company.bank && <div>{doc.company.bank}</div>}
              {doc.company.momo && <div>{doc.company.momo}</div>}
            </div>
          )}
          {doc.terms && <div><span className="font-semibold">Terms: </span>{doc.terms}</div>}
          {doc.footer && <div>{doc.footer}</div>}
        </div>
        {doc.qrValue && (
          <div className={cn('flex flex-col items-center', pos && 'mt-2')}>
            <QrCode value={doc.qrValue} size={pos ? 80 : 96} />
            <div className="text-[10px]">Scan to view and pay</div>
          </div>
        )}
      </div>

      {doc.signatures && doc.signatures.length > 0 && (
        <div className={cn('mt-8 grid gap-6 text-xs', pos ? 'grid-cols-1' : 'grid-cols-2')}>
          {doc.signatures.map((s) => (
            <div key={s}>
              <div className="h-8 border-b border-black" />
              <div>{s}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={cn('flex justify-between py-0.5', bold && 'border-t border-black font-bold')}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
