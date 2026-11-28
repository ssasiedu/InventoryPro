/** Maps a source/document type (as stored in ledgers, journals, approvals and audit) to its screen. */
export const DOC_LINKS: Record<string, string> = {
  sales_invoice: '/app/sales/invoices/', invoice: '/app/sales/invoices/', proforma: '/app/sales/proformas/', credit_note: '/app/sales/credit-notes/',
  receipt: '/app/payments/receipts/', cheque: '/app/cheques/', stock_document: '/app/inventory/documents/', transfer: '/app/inventory/transfers/',
  stock_count: '/app/inventory/counts/', grn: '/app/purchasing/grns/', purchase_order: '/app/purchasing/orders/', requisition: '/app/purchasing/requisitions/',
  vendor_bill: '/app/purchasing/bills/', vendor_payment: '/app/purchasing/payments/', debit_note: '/app/purchasing/debit-notes/', landed_cost: '/app/purchasing/landed-costs/',
  journal: '/app/finance/journals/', manual_journal: '/app/finance/journals/', expense: '/app/finance/expenses/', account_transfer: '/app/finance/account-transfers/',
  driver_payout: '/app/fleet/payouts/', job_order: '/app/fleet/jobs/', work_order: '/app/fleet/work-orders/', online_order: '/app/sales/online-orders/',
  customer: '/app/customers/', vendor: '/app/vendors/', product: '/app/products/', ticket: '/app/tickets/', employee: '/app/hr/employees/',
}

export function docLink(type: string | null | undefined, id: string | null | undefined): string | null {
  if (!type || !id) return null
  const base = DOC_LINKS[type] ?? DOC_LINKS[type.toLowerCase()]
  return base ? `${base}${id}` : null
}
