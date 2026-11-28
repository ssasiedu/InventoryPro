import { useState } from 'react'
import { FileDown, Printer, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { printDefault, printNow, rememberPrintDefault, type PrintFormat, type PrintLayoutKind } from '@/lib/print'
import { documentPdf } from '@/lib/docPdf'
import { downloadBlob } from '@/lib/export'
import { Modal } from './Modal'
import { Button } from './Button'
import { PrintLayout, type PrintDoc } from './PrintLayout'
import { cn } from './cn'

/** Choose A4 / 80 mm / 58 mm and with/without tax breakdown at print time; the choice is remembered per user and branch. */
export function PrintDialog({ open, onClose, doc, docType, branchId, onPrinted }: { open: boolean; onClose: () => void; doc: PrintDoc; docType: string; branchId: string | null; onPrinted?: () => void }) {
  const def = printDefault(docType, branchId, { format: docType === 'receipt' ? 'pos80' : 'a4', layout: 'with_tax' })
  const [format, setFormat] = useState<PrintFormat>(def.format)
  const [layout, setLayout] = useState<PrintLayoutKind>(def.layout)
  const [busy, setBusy] = useState(false)

  const pdf = async (share: boolean) => {
    setBusy(true)
    try {
      const blob = await documentPdf(doc, layout === 'with_tax')
      const file = new File([blob], `${doc.docNo}.pdf`, { type: 'application/pdf' })
      if (share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `${doc.title} ${doc.docNo}` })
      else downloadBlob(blob, `${doc.docNo}.pdf`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title={`Print ${doc.title}`} size="sm"
        footer={<>
          <Button variant="outline" icon={<FileDown className="h-4 w-4" />} loading={busy} onClick={() => pdf(false)}>PDF</Button>
          {typeof navigator !== 'undefined' && 'share' in navigator && <Button variant="outline" icon={<Share2 className="h-4 w-4" />} onClick={() => pdf(true)}>Share</Button>}
          <Button icon={<Printer className="h-4 w-4" />} onClick={() => {
            rememberPrintDefault(docType, branchId, format, layout)
            onClose()
            printNow(format)
            onPrinted?.()
          }}>Print</Button>
        </>}>
        <fieldset className="mb-4">
          <legend className="label">Paper</legend>
          <div className="grid grid-cols-3 gap-2">
            {([['a4', 'A4'], ['pos80', 'POS 80 mm'], ['pos58', 'POS 58 mm']] as const).map(([v, l]) => (
              <button key={v} aria-pressed={format === v} className={cn('min-h-touch rounded-brand border text-sm', format === v ? 'border-primary bg-primary/10 font-semibold' : 'border-border')} onClick={() => setFormat(v)}>{l}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Layout</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['with_tax', 'With tax breakdown'], ['without_tax', 'Without tax breakdown']] as const).map(([v, l]) => (
              <button key={v} aria-pressed={layout === v} className={cn('min-h-touch rounded-brand border text-sm', layout === v ? 'border-primary bg-primary/10 font-semibold' : 'border-border')} onClick={() => setLayout(v)}>{l}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-fg-muted">Without the breakdown, taxed invoices show tax-inclusive totals with a “Prices include taxes” note. Tax that was charged is never hidden.</p>
        </fieldset>
      </Modal>
      <PrintLayout doc={doc} format={format} layout={layout} />
    </>
  )
}
