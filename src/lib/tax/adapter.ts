/**
 * E-VAT readiness: a pluggable adapter for GRA e-invoicing. Disabled by default (setting tax_authority_adapter = "none").
 * Invoice data is kept structured (seller TIN, buyer TIN, tax lines, unique invoice ID) so an adapter can be added
 * without changing the posting engine.
 */
export interface EInvoicePayload {
  invoiceId: string
  invoiceNumber: string
  issuedAt: string
  sellerTin: string
  buyerTin: string | null
  currency: 'GHS'
  lines: { description: string; quantity: string; unitPrice: string; taxable: string; taxClass: string }[]
  taxes: { code: string; rate: string; taxable: string; amount: string }[]
  total: string
}

export interface EInvoiceResult {
  status: 'accepted' | 'rejected' | 'queued'
  reference?: string
  qrPayload?: string
  message?: string
}

export interface TaxAuthorityAdapter {
  readonly name: string
  submit(invoice: EInvoicePayload): Promise<EInvoiceResult>
  cancel(invoiceId: string, reason: string): Promise<EInvoiceResult>
}

/** The default: nothing is sent; invoices remain valid locally. */
export const noopAdapter: TaxAuthorityAdapter = {
  name: 'none',
  async submit() {
    return { status: 'queued', message: 'E-invoicing is not enabled' }
  },
  async cancel() {
    return { status: 'queued', message: 'E-invoicing is not enabled' }
  },
}

const registry = new Map<string, TaxAuthorityAdapter>([[noopAdapter.name, noopAdapter]])

export function registerTaxAdapter(adapter: TaxAuthorityAdapter): void {
  registry.set(adapter.name, adapter)
}

export function getTaxAdapter(name: string | null | undefined): TaxAuthorityAdapter {
  return registry.get(name ?? 'none') ?? noopAdapter
}
