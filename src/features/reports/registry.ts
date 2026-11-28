/**
 * Report library: every report is a Postgres function (rpt_*) or view, run with the caller's RLS.
 * The registry describes parameters, columns and an optional chart; totals and figures come from the database.
 */
export type ParamKind = 'branch' | 'from' | 'to' | 'as_of' | 'year' | 'months' | 'weeks' | 'days' | 'dim' | 'group' | 'account' | 'customer' | 'vendor' | 'product' | 'cmp_from' | 'cmp_to' | 'anomaly_pct' | 'risk_days'
export interface ReportParam { kind: ParamKind; arg: string; label?: string; options?: { value: string; label: string }[]; required?: boolean; default?: string }
export type ColFormat = 'money' | 'qty' | 'pct' | 'date' | 'int' | 'text' | 'bool' | 'month'
export interface ReportDef {
  key: string
  title: string
  category: 'Sales' | 'Receivables' | 'Purchasing & payables' | 'Inventory' | 'Finance' | 'Tax' | 'Fleet' | 'HR & attendance' | 'CRM & service' | 'Executive'
  description: string
  perm: string
  fn?: string
  view?: string
  params: ReportParam[]
  /** column order and formats; unknown columns are shown with an inferred format */
  columns?: [string, string, ColFormat?][]
  hidden?: string[]
  total?: string[]
  chart?: { type: 'line' | 'bar'; x: string; y: string[] }
  link?: { col: string; to: (r: Record<string, unknown>) => string | null }
}

const B: ReportParam = { kind: 'branch', arg: 'p_branch' }
const F: ReportParam = { kind: 'from', arg: 'p_from', required: true }
const T: ReportParam = { kind: 'to', arg: 'p_to', required: true }
const opts = (xs: string[]) => xs.map((x) => ({ value: x, label: x.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) }))
const inv = { col: 'doc_no', to: (r: Record<string, unknown>) => (r.invoice_id ? `/app/sales/invoices/${String(r.invoice_id)}` : null) }

export const REPORTS: ReportDef[] = [
  // ── Sales
  { key: 'sales_daily', title: 'Daily sales summary', category: 'Sales', perm: 'reports.sales', fn: 'rpt_sales_daily', params: [B, F, T], description: 'Invoices, discounts, tax, cost and gross profit per day and branch.', hidden: ['branch_id'], total: ['invoices', 'gross', 'discounts', 'taxable', 'tax', 'total', 'cogs', 'gross_profit'], chart: { type: 'bar', x: 'doc_date', y: ['total', 'gross_profit'] } },
  { key: 'sales_by', title: 'Sales analysis', category: 'Sales', perm: 'reports.sales', fn: 'rpt_sales_by', params: [{ kind: 'dim', arg: 'p_dim', label: 'Group by', options: opts(['product', 'category', 'customer', 'branch', 'sales_rep', 'tier', 'invoice']), default: 'product' }, B, F, T], description: 'Revenue, cost and margin by product, category, customer, branch, sales rep or tier.', hidden: ['key'], total: ['qty', 'revenue', 'cogs', 'gross_profit', 'invoices'], chart: { type: 'bar', x: 'label', y: ['revenue', 'gross_profit'] } },
  { key: 'discounts', title: 'Discount report', category: 'Sales', perm: 'reports.sales', fn: 'rpt_discounts', params: [B, F, T], description: 'Every discount with cashier, tier, percentage and approver – flags cashier discounts above the limit.', hidden: ['invoice_id', 'branch_id'], total: ['discount'], link: inv },
  { key: 'proforma_conversion', title: 'Proforma conversion', category: 'Sales', perm: 'reports.sales', fn: 'rpt_proforma_conversion', params: [B, F, T], description: 'Proformas issued, accepted, declined and converted to invoices.', hidden: ['branch_id'] },
  { key: 'daily_cash', title: 'Daily cash report', category: 'Sales', perm: 'reports.sales', fn: 'rpt_daily_cash', params: [B, F, T], description: 'Receipts by method per cashier and till, with expected vs counted cash.', hidden: ['branch_id', 'till_session_id'], total: ['cash', 'momo', 'card', 'bank_transfer', 'cleared_cheques', 'total'] },
  { key: 'revenue_trend', title: 'Revenue trend and forecast', category: 'Executive', perm: 'reports.director', fn: 'rpt_revenue_trend', params: [B, { kind: 'months', arg: 'p_months', default: '12' }], description: 'Monthly revenue and gross profit with a 3-month moving-average forecast.', columns: [['month', 'Month', 'month'], ['revenue', 'Revenue', 'money'], ['gross_profit', 'Gross profit', 'money'], ['gp_pct', 'GP %', 'pct'], ['moving_avg_3', '3-month average', 'money'], ['forecast', 'Forecast', 'bool']], chart: { type: 'line', x: 'month', y: ['revenue', 'moving_avg_3'] } },
  { key: 'rfm', title: 'Customer RFM segments', category: 'Sales', perm: 'reports.sales', fn: 'rpt_rfm', params: [B, { kind: 'risk_days', arg: 'p_risk_days', default: '60' }], description: 'Recency, frequency and monetary scores; champions, loyal, at risk and lost.', hidden: ['customer_id'], link: { col: 'customer', to: (r) => `/app/customers/${String(r.customer_id)}` } },
  // ── Receivables
  { key: 'invoice_aging', title: 'Receivables aging (by invoice)', category: 'Receivables', perm: 'reports.sales', fn: 'rpt_invoice_aging', params: [B], description: 'Open invoices bucketed current, 1–30, 31–60, 61–90, 90+. Pending cheques are not deducted.', hidden: ['invoice_id'], total: ['balance_due'], link: inv },
  { key: 'customer_aging', title: 'Receivables aging (by customer)', category: 'Receivables', perm: 'reports.sales', view: 'v_customer_aging', params: [B], description: 'Balance per customer by aging bucket.', hidden: ['customer_id', 'org_id', 'branch_id'], total: ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus', 'total'], link: { col: 'display_name', to: (r) => `/app/customers/${String(r.customer_id)}` } },
  { key: 'credit_utilisation', title: 'Credit utilisation', category: 'Receivables', perm: 'reports.sales', fn: 'rpt_credit_utilisation', params: [B], description: 'Credit limit, balance and available credit per customer.', hidden: ['customer_id'], total: ['credit_limit', 'balance', 'overdue'], link: { col: 'customer', to: (r) => `/app/customers/${String(r.customer_id)}` } },
  { key: 'collections_forecast', title: 'Collections forecast', category: 'Receivables', perm: 'reports.sales', fn: 'rpt_collections_forecast', params: [B, { kind: 'weeks', arg: 'p_weeks', default: '8' }], description: 'Expected inflows by week from due invoices and cheques clearing.', total: ['invoices_due', 'cheques_clearing', 'total'], chart: { type: 'bar', x: 'week_start', y: ['invoices_due', 'cheques_clearing'] } },
  { key: 'dso', title: 'DSO and collection efficiency', category: 'Receivables', perm: 'reports.finance', fn: 'rpt_dso', params: [B, F, T], description: 'Days sales outstanding and collection efficiency per branch.', hidden: ['branch_id'] },
  { key: 'customer_statement', title: 'Customer statement', category: 'Receivables', perm: 'reports.sales', fn: 'rpt_customer_statement', params: [{ kind: 'customer', arg: 'p_customer', required: true }, F, T], description: 'Running-balance statement. Only cleared cheques appear.' },
  { key: 'customer_statement_detailed', title: 'Customer statement (detailed)', category: 'Receivables', perm: 'reports.sales', fn: 'rpt_customer_statement_detailed', params: [{ kind: 'customer', arg: 'p_customer', required: true }, F, T], description: 'Each invoice with the payments applied to it and the balance left.', hidden: ['invoice_id', 'allocations'], total: ['grand_total', 'paid', 'balance_due'], link: inv },
  // ── Purchasing & payables
  { key: 'vendor_aging', title: 'Payables aging', category: 'Purchasing & payables', perm: 'reports.purchasing', view: 'v_vendor_aging', params: [B], description: 'What you owe each vendor by aging bucket.', hidden: ['vendor_id', 'org_id', 'branch_id'], total: ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus', 'total'] },
  { key: 'payment_schedule', title: 'Vendor payment schedule', category: 'Purchasing & payables', perm: 'reports.purchasing', fn: 'rpt_payment_schedule', params: [B], description: 'Open bills by due week.', total: ['balance_due'] },
  { key: 'purchase_analysis', title: 'Purchase analysis', category: 'Purchasing & payables', perm: 'reports.purchasing', fn: 'rpt_purchase_analysis', params: [{ kind: 'dim', arg: 'p_dim', label: 'Group by', options: opts(['vendor', 'product', 'category', 'branch']), default: 'vendor' }, B, F, T], description: 'Goods received by vendor, product, category or branch.', hidden: ['key'], total: ['qty', 'value', 'grns'] },
  { key: 'grni', title: 'Goods received not invoiced', category: 'Purchasing & payables', perm: 'reports.purchasing', fn: 'rpt_grni', params: [B], description: 'Posted GRNs not yet fully billed – reconciles to the GRNI account.', hidden: ['grn_id'], total: ['total_value', 'billed_value', 'unbilled'], link: { col: 'doc_no', to: (r) => `/app/purchasing/grns/${String(r.grn_id)}` } },
  { key: 'vendor_statement', title: 'Vendor statement', category: 'Purchasing & payables', perm: 'reports.purchasing', fn: 'rpt_vendor_statement', params: [{ kind: 'vendor', arg: 'p_vendor', required: true }, F, T], description: 'Running balance with a vendor.' },
  // ── Inventory
  { key: 'stock_valuation', title: 'Stock valuation', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_stock_valuation', params: [B, { kind: 'group', arg: 'p_group', label: 'Group by', options: opts(['product', 'category', 'branch', 'warehouse', 'bin']), default: 'product' }], description: 'Quantity and value at weighted average cost – reconciles to the Inventory account.', hidden: ['key'], total: ['qty', 'value'] },
  { key: 'stock_movement', title: 'Stock movement summary', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_stock_movement', params: [B, F, T], description: 'Opening, receipts, transfers, adjustments, sales and closing per product.', hidden: ['product_id'] },
  { key: 'stock_card', title: 'Stock card', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_stock_card', params: [{ kind: 'product', arg: 'p_product', required: true }, { ...B, required: true }, F, T], description: 'Every movement of one product with running quantity and value.', hidden: ['id', 'doc_id'] },
  { key: 'transfers_open', title: 'Transfers in transit', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_transfers_open', params: [B], description: 'Dispatched transfers not yet fully received.', hidden: ['id'], total: ['value'], link: { col: 'doc_no', to: (r) => `/app/inventory/transfers/${String(r.id)}` } },
  { key: 'adjustments', title: 'Adjustments by reason and user', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_adjustments', params: [B, F, T], description: 'Stock adjustments grouped by reason and who posted them.', total: ['documents', 'qty_in', 'qty_out', 'value'] },
  { key: 'below_reorder', title: 'Below reorder level', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_below_reorder', params: [B], description: 'Products whose available quantity is at or below the reorder level, with a suggested order.', hidden: ['product_id', 'branch_id'] },
  { key: 'slow_moving', title: 'Slow-moving and dead stock', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_slow_moving', params: [B, { kind: 'days', arg: 'p_days', default: '90' }], description: 'Stock with no sale in the period.', hidden: ['product_id'], total: ['on_hand', 'value'] },
  { key: 'abc_analysis', title: 'ABC analysis', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_abc_analysis', params: [B, F, T], description: 'Products classed A (top 80% of revenue), B (next 15%), C (rest).', hidden: ['product_id'] },
  { key: 'inventory_turnover', title: 'Inventory turnover', category: 'Inventory', perm: 'reports.inventory', fn: 'rpt_inventory_turnover', params: [B, F, T], description: 'COGS ÷ average inventory and days of stock.', hidden: ['product_id'] },
  // ── Finance
  { key: 'trial_balance', title: 'Trial balance', category: 'Finance', perm: 'reports.finance', fn: 'rpt_trial_balance', params: [B, F, T], description: 'Opening, movements and closing per account. Debits equal credits.', hidden: ['account_id'], total: ['opening', 'debit', 'credit', 'closing'] },
  { key: 'profit_and_loss', title: 'Profit and loss', category: 'Finance', perm: 'reports.finance', fn: 'rpt_profit_and_loss', params: [B, F, T, { kind: 'cmp_from', arg: 'p_cmp_from', label: 'Compare from' }, { kind: 'cmp_to', arg: 'p_cmp_to', label: 'Compare to' }], description: 'Income, cost of sales and expenses with an optional comparison period.', hidden: ['account_id'] },
  { key: 'balance_sheet', title: 'Balance sheet', category: 'Finance', perm: 'reports.finance', fn: 'rpt_balance_sheet', params: [B, { kind: 'as_of', arg: 'p_as_of', required: true }], description: 'Assets, liabilities and equity at a date (current-year profit included).', hidden: ['account_id'] },
  { key: 'general_ledger', title: 'General ledger', category: 'Finance', perm: 'reports.finance', fn: 'rpt_general_ledger', params: [{ kind: 'account', arg: 'p_account', required: true }, B, F, T], description: 'Every posting to an account with running balance.', hidden: ['journal_id'], total: ['debit', 'credit'], link: { col: 'journal_no', to: (r) => (r.journal_id ? `/app/finance/journals/${String(r.journal_id)}` : null) } },
  { key: 'cash_flow', title: 'Cash flow (indirect)', category: 'Finance', perm: 'reports.finance', fn: 'rpt_cash_flow_indirect', params: [B, F, T], description: 'Net profit adjusted for working-capital movements.' },
  { key: 'cash_receipts_payments', title: 'Cash receipts and payments', category: 'Finance', perm: 'reports.finance', fn: 'rpt_cash_receipts_payments', params: [B, F, T], description: 'Money in and out of cash, bank and MoMo accounts by category.' },
  { key: 'cash_position', title: 'Cash position', category: 'Finance', perm: 'reports.finance', fn: 'rpt_cash_position', params: [B], description: 'Current balance of every cash, bank, MoMo and petty-cash account.', hidden: ['bank_account_id'], total: ['balance'] },
  { key: 'expense_analysis', title: 'Expense analysis', category: 'Finance', perm: 'reports.finance', fn: 'rpt_expense_analysis', params: [B, F, T], description: 'Expenses by account and month.', hidden: ['account_id'], total: ['amount'] },
  { key: 'budget_vs_actual', title: 'Budget vs actual', category: 'Finance', perm: 'reports.finance', fn: 'rpt_budget_vs_actual', params: [B, { kind: 'year', arg: 'p_year', required: true }], description: 'Monthly budget against posted actuals.', hidden: ['account_id'], total: ['budget', 'actual', 'variance'] },
  // ── Tax
  { key: 'output_tax_register', title: 'Output tax register', category: 'Tax', perm: 'reports.finance', fn: 'rpt_output_tax_register', params: [B, F, T], description: 'Sales documents with NHIL, GETFund and VAT and the buyer TIN.', total: ['taxable', 'nhil', 'getfund', 'vat', 'total_tax'] },
  { key: 'input_tax_register', title: 'Input tax register', category: 'Tax', perm: 'reports.finance', fn: 'rpt_input_tax_register', params: [B, F, T], description: 'Purchase documents with recoverable input taxes and the vendor TIN.', total: ['taxable', 'nhil', 'getfund', 'vat', 'total_tax'] },
  { key: 'tax_return', title: 'VAT return summary', category: 'Tax', perm: 'reports.finance', fn: 'rpt_tax_return', params: [B, F, T], description: 'Output tax, input tax and net payable per tax per month – the figures for the GRA return.', total: ['output_tax', 'input_tax', 'net_payable', 'taxable_sales', 'exempt_sales'] },
  // ── Fleet
  { key: 'jobs', title: 'Jobs by driver / vehicle', category: 'Fleet', perm: 'reports.fleet', fn: 'rpt_jobs', params: [B, F, T, { kind: 'group', arg: 'p_group', label: 'Group by', options: opts(['driver', 'vehicle']), default: 'driver' }], description: 'Jobs, verified, cancelled, driver pay and average duration.', hidden: ['key'], total: ['jobs', 'verified', 'cancelled', 'driver_amount', 'customer_charges'] },
  { key: 'fuel_efficiency', title: 'Fuel efficiency', category: 'Fleet', perm: 'reports.fleet', fn: 'rpt_fuel_efficiency', params: [B, F, T, { kind: 'anomaly_pct', arg: 'p_anomaly_pct', label: 'Flag worse than norm by (%)', default: '20' }], description: 'Litres, km per litre and cost per km against each vehicle’s norm; anomalies flagged.', hidden: ['vehicle_id'], total: ['litres', 'amount', 'km'] },
  { key: 'maintenance_cost', title: 'Maintenance cost and downtime', category: 'Fleet', perm: 'reports.fleet', fn: 'rpt_maintenance_cost', params: [B, F, T], description: 'Work orders, cost and downtime days per vehicle.', hidden: ['vehicle_id'], total: ['work_orders', 'cost', 'downtime_days'] },
  { key: 'vehicle_utilisation', title: 'Vehicle utilisation', category: 'Fleet', perm: 'reports.fleet', fn: 'rpt_vehicle_utilisation', params: [B, F, T], description: 'Days each vehicle was on a job in the period.', hidden: ['vehicle_id'] },
  // ── HR
  { key: 'lateness_ranking', title: 'Lateness ranking', category: 'HR & attendance', perm: 'reports.hr', fn: 'rpt_lateness_ranking', params: [B, F, T], description: 'Staff ranked by late days and minutes.', hidden: ['employee_id'] },
  { key: 'absence_trend', title: 'Absence trend', category: 'HR & attendance', perm: 'reports.hr', fn: 'rpt_absence_trend', params: [B, { kind: 'months', arg: 'p_months', default: '6' }], description: 'Scheduled vs present days by month.', columns: [['month', 'Month', 'month'], ['scheduled', 'Scheduled', 'int'], ['present', 'Present', 'int'], ['absent', 'Absent', 'int'], ['absence_pct', 'Absence %', 'pct']], chart: { type: 'line', x: 'month', y: ['absence_pct'] } },
  // ── CRM & service
  { key: 'pipeline', title: 'Pipeline value', category: 'CRM & service', perm: 'reports.sales', fn: 'rpt_pipeline', params: [B], description: 'Leads and weighted value per stage.', hidden: ['stage_id', 'sort_order'], total: ['leads', 'value', 'weighted_value'], chart: { type: 'bar', x: 'stage', y: ['value', 'weighted_value'] } },
  { key: 'crm_conversion', title: 'Lead conversion', category: 'CRM & service', perm: 'reports.sales', fn: 'rpt_crm_conversion', params: [B, F, T, { kind: 'group', arg: 'p_group', label: 'Group by', options: opts(['source', 'owner']), default: 'source' }], description: 'Conversion rate and time to close by source or owner.', hidden: ['key'] },
  { key: 'win_loss', title: 'Lost-deal reasons', category: 'CRM & service', perm: 'reports.sales', fn: 'rpt_win_loss_reasons', params: [B, F, T], description: 'Why leads were lost and the value at stake.' },
  { key: 'ticket_sla', title: 'Ticket SLA', category: 'CRM & service', perm: 'reports.view', fn: 'rpt_ticket_sla', params: [B, F, T], description: 'First-response and resolution SLA compliance by category.', hidden: ['branch_id'] },
  { key: 'nps', title: 'Net Promoter Score', category: 'CRM & service', perm: 'reports.view', fn: 'rpt_nps', params: [F, T], description: 'Monthly NPS with promoters, passives and detractors.', columns: [['month', 'Month', 'month'], ['responses', 'Responses', 'int'], ['promoters', 'Promoters', 'int'], ['passives', 'Passives', 'int'], ['detractors', 'Detractors', 'int'], ['nps', 'NPS', 'int']], chart: { type: 'line', x: 'month', y: ['nps'] } },
  { key: 'sms_usage', title: 'SMS usage and cost', category: 'CRM & service', perm: 'reports.view', fn: 'rpt_sms_usage', params: [B, F, T], description: 'Messages, segments, delivery and cost by month and event.', total: ['messages', 'segments', 'delivered', 'failed', 'cost'] },
  // ── Executive
  { key: 'branch_league', title: 'Branch league table', category: 'Executive', perm: 'reports.director', fn: 'rpt_branch_league', params: [F, T], description: 'Sales, gross profit, collections, DSO and stock value per branch.', hidden: ['branch_id'], total: ['sales', 'gross_profit', 'collections', 'stock_value'], chart: { type: 'bar', x: 'branch', y: ['sales', 'gross_profit'] } },
]

export const reportByKey = (k: string) => REPORTS.find((r) => r.key === k)

const MONEY = /(amount|total|value|revenue|cogs|profit|balance|cost|price|sales|tax|vat|nhil|getfund|debit|credit|opening|closing|discount|limit|available|overdue|due|paid|payable|cash|momo|card|transfer|cheques|budget|actual|variance|charges|gross|net|subtotal|taxable|exempt|collections|monetary|unbilled|billed|current|d1_30|d31_60|d61_90|d90_plus)/
export function inferFormat(col: string, sample: unknown): ColFormat {
  if (/_pct$|^pct|percent|utilisation|efficiency|share|cumulative/.test(col)) return 'pct'
  if (/(^|_)date$|_on$|^due_date|last_purchase|last_sale|week_start|line_date|doc_date/.test(col)) return 'date'
  if (col === 'month') return 'month'
  if (typeof sample === 'boolean') return 'bool'
  if (/(qty|on_hand|litres|km|hours|days|turnover|score|count|jobs|leads|invoices|documents|messages|segments|responses|frequency)/.test(col)) return 'qty'
  if (MONEY.test(col)) return 'money'
  return typeof sample === 'number' ? 'qty' : 'text'
}
