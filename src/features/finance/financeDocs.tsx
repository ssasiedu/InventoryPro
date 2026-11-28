import { useMemo } from 'react'
import { formatMoney, sum, toDecimalString, toPesewas } from '@/lib/money'
import { formatDate, todayIso } from '@/lib/format'
import { Badge, DocumentStatusPill } from '@/components/ui'
import { DocEditor, DocList, type DocConfig } from '@/features/_framework/DocEditor'
import type { FieldSpec, Q, Row } from '@/features/_framework/types'

const money = (k: string) => (r: Row) => formatMoney(String(r[k] ?? 0))
const p = (v: unknown) => { try { return toPesewas(String(v ?? '0') || '0') } catch { return 0n } }
const accountLookup = (name: string, label: string, required = true, base?: (q: Q) => Q): FieldSpec => ({
  name, label, type: 'lookup', required,
  lookup: { table: 'accounts', label: (r) => `${String(r.code)} ${String(r.name)}`, search: ['code', 'name'], base: base ?? ((q: Q) => q.eq('is_postable', true)) },
})
const bankLookup = (name: string, label: string, extra?: (q: Q) => Q): FieldSpec => ({
  name, label, type: 'lookup', required: true, lookup: { table: 'bank_accounts', label: 'name', sublabel: (r) => String(r.kind), search: ['name'], base: extra ?? ((q: Q) => q.eq('is_active', true)) },
})

// ───────────────────────── Manual journals
function useJournalConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'journals', title: 'Journal entries', singular: 'Journal', basePath: '/app/finance/journals', table: 'journals', linesTable: 'journal_lines', fk: 'journal_id',
    search: ['doc_no', 'memo', 'source_no'], branchCol: 'branch_id', viewPerm: 'finance.view', editPerm: 'finance.edit', entityType: 'journal',
    listColumns: [
      { key: 'doc_no', header: 'Journal', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'doc_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.doc_date as string) },
      { key: 'source_type', header: 'Source', cell: (r) => <Badge tone={r.source_type === 'manual' ? 'purple' : 'gray'}>{String(r.source_type).replace('_', ' ')}</Badge> },
      { key: 'source_no', header: 'Document' }, { key: 'memo', header: 'Memo', mobile: 'subtitle' }, { key: 'total_debit', header: 'Amount', align: 'right', cell: money('total_debit'), mobile: 'meta' },
      { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
    ],
    listFilters: [{ key: 'source_type', label: 'Source', type: 'select', options: ['manual', 'sales_invoice', 'receipt', 'grn', 'vendor_bill', 'vendor_payment', 'stock_document', 'expense', 'cheque', 'credit_note', 'driver_payout', 'opening_balance'].map((s) => ({ value: s, label: s.replace('_', ' ') })) },
      { key: 'status', label: 'Status', type: 'select', options: ['draft', 'validated', 'posted', 'cancelled'].map((s) => ({ value: s, label: s })) }, { key: 'doc_date__from', label: 'From', type: 'date' }, { key: 'doc_date__to', label: 'To', type: 'date' }],
    headerFields: [{ name: 'doc_date', label: 'Date', type: 'date', required: true }, { name: 'memo', label: 'Memo', type: 'text', required: true, span: 2 },
      { name: 'auto_reverse_on', label: 'Auto-reverse on (accruals)', type: 'date' }],
    lineFields: [{ name: 'account_id', label: 'Account', type: 'account', required: true, width: 'min-w-[260px]' }, { name: 'memo', label: 'Line memo', type: 'text' }, { name: 'debit', label: 'Debit', type: 'money' }, { name: 'credit', label: 'Credit', type: 'money' }, { name: 'branch_id', label: 'Branch', type: 'hidden' }],
    lineDefaults: (d) => ({ branch_id: d.branch_id, doc_date: d.doc_date, debit: 0, credit: 0 }),
    newDefaults: () => ({ doc_date: todayIso(), source_type: 'manual' }),
    editable: (d) => d.status === 'draft' && d.source_type === 'manual',
    validateLines: (lines) => {
      const used = lines.filter((l) => l.account_id)
      if (used.some((l) => p(l.debit) > 0n && p(l.credit) > 0n)) return 'A line can have a debit or a credit, not both'
      const d = sum(used.map((l) => p(l.debit))); const c = sum(used.map((l) => p(l.credit)))
      return d !== c ? `Journal does not balance: debits ${toDecimalString(d)} vs credits ${toDecimalString(c)}` : null
    },
    totals: (lines) => {
      const d = sum(lines.map((l) => p(l.debit))); const c = sum(lines.map((l) => p(l.credit)))
      return <div className={`text-right text-sm ${d === c ? '' : 'text-red-700'}`}>Debits {formatMoney(toDecimalString(d))} · Credits {formatMoney(toDecimalString(c))}{d !== c && ` · out by ${formatMoney(toDecimalString(d - c))}`}</div>
    },
    actions: [
      { label: 'Validate', rpc: 'validate_journal', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft' && d.source_type === 'manual', variant: 'outline', success: 'Journal validated' },
      { label: 'Post', rpc: 'post_journal', args: (d) => ({ p_id: d.id }), when: (d) => ['draft', 'validated'].includes(d.status as string) && d.source_type === 'manual', perm: 'finance.post', success: 'Journal posted' },
      { label: 'Cancel', rpc: 'cancel_document', args: (d) => ({ p_table: 'journals', p_id: d.id }), reasonArg: 'p_reason', when: (d) => ['draft', 'validated'].includes(d.status as string) && d.source_type === 'manual', variant: 'danger', confirm: 'Cancel this journal?' },
      { label: 'Reverse', rpc: 'reverse_document', args: (d) => ({ p_type: 'journal', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'posted' && d.source_type === 'manual' && !d.reversed_by_id, variant: 'danger', perm: 'finance.post', confirm: 'Post a reversing journal dated today?' },
    ],
  }), [])
}
export function JournalList() { return <DocList config={useJournalConfig()} /> }
export function JournalEditor() { return <DocEditor config={useJournalConfig()} /> }

// ───────────────────────── Expenses (also petty cash)
export function useExpenseConfig(petty = false): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: petty ? 'petty-cash' : 'expenses', title: petty ? 'Petty cash vouchers' : 'Expenses', singular: petty ? 'Petty cash voucher' : 'Expense', basePath: '/app/finance/expenses', table: 'expenses',
    listSelect: '*, accounts!expenses_account_id_fkey(code, name)', listBase: petty ? (q) => q.eq('is_petty_cash', true) : undefined,
    search: ['doc_no', 'description', 'payee'], branchCol: 'branch_id', viewPerm: 'expenses.view', editPerm: 'expenses.edit', entityType: 'expense',
    listColumns: [
      { key: 'doc_no', header: 'Voucher', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'doc_date', header: 'Date', sortable: true, cell: (r) => formatDate(r.doc_date as string) },
      { key: 'account', header: 'Account', cell: (r) => { const a = r.accounts as Row | null; return a ? `${String(a.code)} ${String(a.name)}` : '' } }, { key: 'payee', header: 'Payee', mobile: 'subtitle' }, { key: 'description', header: 'Description' },
      { key: 'total', header: 'Total', align: 'right', cell: money('total'), mobile: 'meta' }, { key: 'is_petty_cash', header: '', cell: (r) => (r.is_petty_cash ? <Badge>Petty cash</Badge> : '') },
      { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.reversed_by_id ? 'reversed' : (r.status as string)} /> },
    ],
    headerFields: [
      { name: 'doc_date', label: 'Date', type: 'date', required: true }, accountLookup('account_id', 'Expense account', true, (q) => q.eq('is_postable', true).in('account_type', ['expense', 'cost_of_sales', 'asset'])),
      { name: 'payee', label: 'Payee', type: 'text' }, { name: 'vendor_id', label: 'Vendor (optional)', type: 'lookup', lookup: { table: 'vendors', label: 'name', search: ['name', 'code'] } },
      { name: 'description', label: 'Description', type: 'text', required: true, span: 2 }, { name: 'amount', label: 'Amount (ex tax)', type: 'money', required: true },
      { name: 'tax_class', label: 'Input tax', type: 'select', options: [{ value: 'exempt', label: 'No VAT invoice' }, { value: 'standard', label: 'VAT invoice (claim input tax)' }], defaultValue: 'exempt' },
      bankLookup('paid_from_id', 'Paid from'), { name: 'is_petty_cash', label: 'Petty cash voucher', type: 'checkbox', defaultValue: petty },
      { name: 'vehicle_id', label: 'Vehicle (fleet costs)', type: 'lookup', lookup: { table: 'vehicles', label: 'registration_no', search: ['registration_no'] } },
    ],
    newDefaults: () => ({ doc_date: todayIso(), is_petty_cash: petty || new URLSearchParams(window.location.search).has('petty'), tax_class: 'exempt' }),
    editable: (d) => d.status === 'draft',
    totals: (_l, d) => (d.total !== undefined ? <div className="text-right text-sm">Tax {formatMoney(String(d.tax_amount ?? 0))} · <b>Total {formatMoney(String(d.total ?? 0))}</b></div> : null),
    actions: [
      { label: 'Post', rpc: 'post_expense', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', perm: 'expenses.edit', success: 'Expense posted' },
      { label: 'Cancel', rpc: 'cancel_document', args: (d) => ({ p_table: 'expenses', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'draft', variant: 'danger', confirm: 'Cancel this expense?' },
      { label: 'Reverse', rpc: 'reverse_document', args: (d) => ({ p_type: 'expense', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'posted' && !d.reversed_by_id, variant: 'danger', perm: 'expenses.approve', confirm: 'Reverse this expense?' },
    ],
    print: (d) => ({ title: d.is_petty_cash ? 'Petty Cash Voucher' : 'Payment Voucher', docNo: String(d.doc_no ?? 'DRAFT'), date: String(d.doc_date), party: { label: 'Paid to', name: String(d.payee ?? '') }, lines: [{ description: String(d.description ?? ''), amount: String(d.amount ?? 0) }], totals: { taxes: [{ code: 'TAX', name: 'Input tax', rate: 0, amount: String(d.tax_amount ?? 0) }], grandTotal: String(d.total ?? 0) }, signatures: ['Prepared by', 'Approved by', 'Received by'] }),
    printDocType: 'voucher',
  }), [petty])
}
export function ExpenseList() { return <DocList config={useExpenseConfig(false)} /> }
export function ExpenseEditor() { return <DocEditor config={useExpenseConfig(false)} /> }

// ───────────────────────── Account transfers (bank ↔ cash ↔ MoMo)
function useTransferConfig(): DocConfig {
  return useMemo<DocConfig>(() => ({
    key: 'account-transfers', title: 'Account transfers', singular: 'Account transfer', basePath: '/app/finance/account-transfers', table: 'account_transfers', search: ['doc_no', 'reference', 'purpose'], branchCol: 'branch_id', viewPerm: 'finance.view', editPerm: 'finance.edit',
    listSelect: '*, from:bank_accounts!account_transfers_from_account_id_fkey(name), to:bank_accounts!account_transfers_to_account_id_fkey(name)',
    listColumns: [
      { key: 'doc_no', header: 'Transfer', mobile: 'title', cell: (r) => (r.doc_no as string) ?? 'Draft' }, { key: 'doc_date', header: 'Date', cell: (r) => formatDate(r.doc_date as string) },
      { key: 'from', header: 'From', cell: (r) => String((r.from as Row | null)?.name ?? ''), mobile: 'subtitle' }, { key: 'to', header: 'To', cell: (r) => String((r.to as Row | null)?.name ?? '') },
      { key: 'amount', header: 'Amount', align: 'right', cell: money('amount'), mobile: 'meta' }, { key: 'charges', header: 'Charges', align: 'right', cell: money('charges') }, { key: 'status', header: 'Status', cell: (r) => <DocumentStatusPill status={r.status as string} /> },
    ],
    headerFields: [{ name: 'doc_date', label: 'Date', type: 'date', required: true }, bankLookup('from_account_id', 'From account'), bankLookup('to_account_id', 'To account'),
      { name: 'amount', label: 'Amount', type: 'money', required: true }, { name: 'charges', label: 'Bank / MoMo charges', type: 'money' }, { name: 'reference', label: 'Reference', type: 'text' }, { name: 'purpose', label: 'Purpose (e.g. cash banking, float top-up)', type: 'text', span: 3 }],
    newDefaults: () => ({ doc_date: todayIso() }),
    editable: (d) => d.status === 'draft',
    actions: [{ label: 'Post', rpc: 'post_account_transfer', args: (d) => ({ p_id: d.id }), when: (d) => d.status === 'draft', perm: 'finance.post', success: 'Transfer posted' },
      { label: 'Cancel', rpc: 'cancel_document', args: (d) => ({ p_table: 'account_transfers', p_id: d.id }), reasonArg: 'p_reason', when: (d) => d.status === 'draft', variant: 'danger', confirm: 'Cancel?' }],
  }), [])
}
export function AccountTransferList() { return <DocList config={useTransferConfig()} /> }
export function AccountTransferEditor() { return <DocEditor config={useTransferConfig()} /> }
