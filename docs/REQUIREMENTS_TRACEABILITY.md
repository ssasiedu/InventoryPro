# Requirements traceability

Each numbered section and bullet of the brief is mapped to the tables, functions, screens and tests that satisfy it. Paths are relative to the repository root; SQL objects live in `supabase/migrations/` (file number in brackets), screens in `src/features/`. Tests: **AT-n** = `supabase/tests/acceptance_test.sql` test n, **SM** = `smoke_test.sql`, **RLS** = `rls_test.sql`, **UT:x** = `src/tests/x.test.ts`.

Status legend: ✅ built and tested · ✔ built (UI flow; database part tested where marked) · ◐ partly built (see note and ASSUMPTIONS) · ○ optional, not built.

## 1. Role and mission

| Requirement | Where | Status |
|---|---|---|
| 1.1 Read brief, write ARCHITECTURE.md and this file | `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS_TRACEABILITY.md` | ✅ |
| 1.2 Ambiguity → protect accuracy, record assumption | `docs/ASSUMPTIONS.md` (A-01…A-40) | ✅ |
| 1.3 Money and stock reconcile (ledger↔balances, sub-ledgers↔GL, invoices↔statements) | `stock_ledger` → `stock_balances` trigger [0006]; `data_health_checks()` [0017]; `pages: import-export/AdminPages → DataHealthPage` | ✅ AT-18, SM (health after reset) |
| 1.4 Business vocabulary (proforma, waybill, bin, NHIL, GETFund, cheque clearing) | All screens and print layouts | ✔ |

## 2. Tech stack and architecture rules

| Requirement | Where | Status |
|---|---|---|
| Vite + React 18 + TS strict + Tailwind | `package.json`, `vite.config.ts`, `tsconfig.json` (`strict`, `noUnused*`), `tailwind.config.ts` | ✔ (A-40) |
| Exact pinned versions | `package.json` (no `^`/`~`) | ✅ |
| Recommended libraries | react-router-dom, react-query, react-table, supabase-js, react-hook-form + zod, recharts, @dnd-kit, date-fns(-tz), papaparse, xlsx, qrcode, signature_pad, lucide-react, sonner, vite-plugin-pwa, jspdf, fflate | ✅ |
| Feature folders + shared ui/lib/hooks/types; generated DB types | `src/features/*`, `src/components/ui`, `src/lib`, `src/hooks`, `src/types/database.ts` (`npm run gen:types`) | ✅ |
| Design system (Button, Input, Select, Combobox, DataTable server paging/sort/filters/column chooser/export, Modal, Drawer, Tabs, Badge, StatCard, EmptyState, Skeleton, ConfirmDialog, DocumentStatusPill, PrintLayout) | `src/components/ui/*` | ✅ |
| Every posting is one transactional RPC; browser never writes ledgers or computes authoritative totals | `post_*`, `pos_pay_and_post`, `clear_cheque`, `dispatch_transfer`/`accept_transfer`, `post_journal`, `run_driver_payout` …; table grants revoked [0018]; `calc_document()` server totals [0008] | ✅ AT-10 (direct writes denied), AT-12 |
| Edge Functions for secrets/outside calls | `supabase/functions/` hubtel-checkout, hubtel-receive-money, hubtel-callback, hubtel-status-check, send-sms, sms-worker, otp-request, otp-verify, waybill-link, scheduled-jobs (+ admin-users), `_shared/` | ✔ |
| pg_cron + pg_net schedules | `invoke_edge_function()` + `cron.schedule` [0019] | ✔ |
| Realtime | publication [0019]; `src/hooks/useRealtime.ts` used by POS stock, notifications, tickets, MoMo status | ✔ |
| Storage buckets | [0019]: product-images, branding (public); attachments, signatures, employee-docs, cheque-scans (private) | ✔ |
| numeric(18,2)/(18,3)/(9,4); no floats; pesewas in UI | column types throughout; `src/lib/money.ts` (bigint) | ✅ UT:money |
| No service-role key / Hubtel secrets in the browser | only `VITE_SUPABASE_URL/ANON_KEY` in `.env.example`; secrets read in `supabase/functions/_shared` | ✅ |
| Multi-tenant ready (org_id + branch_id + RLS) | every business table; RLS [0018] | ✅ RLS |
| GHS, Africa/Accra, DD/MM/YYYY configurable | `localisation` setting; *Settings → Localisation*; `src/lib/format.ts` | ✔ |

## 3. Branches, users, roles and data scoping

| Requirement | Where | Status |
|---|---|---|
| Branch model: code, name, address, phone, GPS, default warehouse/sales bin, managers, own sequences | `branches`, `user_branches.is_manager`, `number_sequences` [0002]; `create_branch()` [0021]; *Settings → Branches* | ✅ |
| Users in several branches with a default | `user_branches.is_default`; `upsert_staff_user()` [0020]; *Settings → Users* | ✔ |
| Super Admin / Director all branches + “All branches” option | `branches.all` permission, `has_all_branches()`; `components/layout/BranchSwitcher.tsx` | ✔ |
| Selected branch is global, persisted, filters everything | `profiles.selected_branch_id`, `set_selected_branch()`; `stores/session.tsx`; DataTable `branchCol` | ✔ |
| Branch-specific transactions; company-wide masters; per-branch and consolidated balances | `branch_id` on transactions; masters without; `v_customer_balances` | ✔ |
| RLS enforces scoping (Kumasi cannot read Accra) | `staff_row_ok()` policies [0018] | ✅ AT-10, RLS |
| Seeded roles (Super Admin … Customer) with data-driven permissions editable in UI | `seed_org_defaults()` [0021]; *Settings → Roles & permissions*; README §7 matrix | ✅ |
| Generic approval engine (rule, threshold, approver role, approve/reject with comment, log) used for discounts, credit overrides, adjustments, manual journals, voids, payouts, vendor payments | `approval_rules`, `approvals`, `approval_log`, `approval_check()`, `decide_approval()` [0002/0003]; `features/approvals` | ✅ AT-4, AT-5, SM (adjustment approval) |

## 4. Master data

| Requirement | Where | Status |
|---|---|---|
| Customers: individual/business fields, contacts with own portal access | `customers`, `customer_contacts` [0004]; `customers/CustomersPage.tsx` (form), *Invite to portal* | ✔ |
| Commercial settings (tier, limit, terms, tax status + certificate/expiry/upload, WHT flag, home branch, rep, tags, SMS opt-in, print format) | `customers` columns; `customerFields()` | ✔ |
| Walk-in customer per branch (General, no credit, cash/MoMo/card) | `create_branch()` [0021]; unique index `customers_one_walkin_per_branch` | ✅ AT-4 |
| Customer card: tiles, quick actions (SMS with counter, proforma, invoice, receive payment, statements, portal invite), tabs (invoices, payments, cheques, statement, tickets, SMS, surveys, CRM, attachments, audit) | `customers/CustomerCard.tsx`, `sms/DirectSms.tsx` | ✔ |
| Vendors with card | `vendors`, `vendor_contacts`; `vendors/VendorsPage.tsx` (`VendorCard`) | ✔ |
| Products: SKU, barcodes, pack conversions, category, brand, unit, tax class, serial flag, per-branch reorder, active | `products`, `product_barcodes`, `product_units`, `product_reorder_levels` [0004]; `products/ProductCard.tsx` | ✔ |
| Images (several, one primary, thumbnails) shown in lists, POS, line picker, store | `product_images`; `lib/storage.ts uploadProductImage` (1400/320 px); POS grid, ProductPicker, shop | ✔ |
| Weighted average cost + cost history | `apply_receipt_cost()` [0006], `cost_history` | ✅ SM (GRN updates cost) |
| Four tiers, methods (markup/margin/add-on/manual), per-category/product overrides, rounding, tax-inclusive flag | `price_tiers`, `price_rules`, `compute_tier_price()`, `apply_rounding()` [0007] | ✅ AT-6, UT:pricing |
| Recalculate on cost change, auto or approval queue; price history | `products_cost_changed` trigger, `price_recalc_queue`, `decide_price_changes()`, `price_history` | ✅ SM |
| Block selling below cost without `sales.sell_below_cost` | `post_invoice()` [0008] | ✔ |
| Price List Manager (grid × tiers, bulk rules) | `pricing/PriceListManager.tsx` | ✔ |
| Import/export every master (template CSV/XLSX, preview, row errors, dry run, commit, upsert by code, one transaction, import log) | `import_rows()` + `write_import_log()` [0022]; `import-export/AdminPages.tsx` (products, customers, contacts, vendors, categories, units, chart of accounts, bins, employees, vehicles, drivers, rate cards, CRM leads, opening stock); opening balances in `finance/OpeningBalances.tsx` | ✅ SM (dry run, commit, upsert, rollback) |
| Every list exports CSV/XLSX/PDF with current filters | `DataTable` ExportMenu, `lib/export.ts` | ✔ |

## 5. Inventory and warehousing

| Requirement | Where | Status |
|---|---|---|
| Branch → warehouse → bin (types); In-Transit per branch; balances only by trigger | `warehouses`, `bins`, `stock_balances` + `trg_stock_ledger_apply` [0006]; *Inventory → Locations* | ✅ AT-10 (no direct writes) |
| Draft / Validated / Posted / Cancelled for every document; status filters and pills | `doc_status` enum; immutability triggers [0003]; `DocEditor`/`DocList` | ✅ AT-12 |
| Posting checks stock, period lock and permissions in SQL | `stock_move()`, `assert_period_open()`, `require_permission()` | ✅ |
| 5.1 Adjustments with reason codes, cost on positive, approval above value | `post_stock_document()` [0006]; `inventory/stockDocs.tsx` | ✅ SM |
| 5.2 Bin-to-bin transfer | same, `doc_type = bin_transfer` | ✅ SM |
| 5.3 Inter-branch transfer: dispatch to In-Transit + waybill + optional job; SMS/in-app to receiving manager; acceptance per line with bins, shortages/damages → discrepancy + adjustment, partial; stock added only on acceptance; SMS back | `dispatch_transfer()`, `accept_transfer()`, `transfer_receipts`, `transfer_discrepancies`, `create_job_for_transfer()`; `stockDocs.tsx TransferPanel` | ✅ AT-7 |
| 5.4 GRN and sales issue by their own posting functions | `post_grn()` [0010], `post_invoice()` [0008] | ✅ SM |
| 5.5 Stock count: freeze, mobile/barcode count by bin, variances, post | `stock_counts`, `start_stock_count()`, `record_count()`, `post_stock_count()`; `inventory/StockCountPage.tsx` | ✅ SM |
| 5.6 Customer and vendor returns | `post_credit_note()` [0008], `post_debit_note()` [0010] | ✅ SM |
| Product journal: immutable line with all fields, clickable doc link, stock card + global report | `stock_ledger` (+ running qty/value), `rpt_stock_card()`; `inventory/InventoryPages.tsx ProductJournalPage`, ProductCard *Stock card* | ✅ AT-7 |
| Serial register, duplicate warning, warranty lookup | `serial_register`, `check_serials()`, `warranty_lookup()` [0020]; *Inventory → Serials* | ✅ SM |
| Negative stock per branch (default block); default sales bin; FEFO (optional) | `branches.allow_negative_stock`, `default_sales_bin_id`; `products.is_batch_tracked` (batch capture on GRN) | ◐ FEFO picking not automated |
| Inventory reports (on hand/valuation, movement, card, ledger, transit, adjustments, below reorder, slow/dead, ABC, turnover, serials, count history) | `v_stock_on_hand`, `rpt_stock_valuation`, `rpt_stock_movement`, `rpt_stock_card`, `rpt_transfers_open`, `rpt_adjustments`, `rpt_below_reorder`, `rpt_slow_moving`, `rpt_abc_analysis`, `rpt_inventory_turnover` [0016]; `reports/registry.ts` | ✅ SM (every report runs) |

## 6. Sales and POS

| Requirement | Where | Status |
|---|---|---|
| Proforma: validity, print/SMS/share, accept/decline, convert (two-way link), portal accept | `proformas`, `save_proforma`, `issue_proforma`, `set_proforma_response`, `convert_proforma` [0008]; `sales/SalesDocEditor.tsx`; portal `PortalProformas` | ✅ SM |
| Line grid: product picker (thumb, name/SKU/barcode, camera), serial chips (one per unit, duplicate warning), available qty (red, realtime), bin, qty, tier price (override by permission), line discount, tax class, total | `SalesDocEditor.tsx SalesLines`, `ProductPicker`, `useRealtime('stock_balances')`, `check_serials()` | ✔ |
| Totals order: subtotal, invoice discount, taxable, NHIL/GETFund/VAT, grand total, paid, balance | `calc_document()`; `TotalsTable` | ✅ AT-1 |
| Cashier discount rule in DB (walk-in/General only, ≤3%, example 1,000 → 1,164, 3.5% rejected via API, overrides by PIN/approval logged) | `validate_discount()`, `discount_limit_pct()`, `override_discount_with_pin()`, `discount_overrides`; `rpt_discounts` | ✅ AT-4, UT:discount |
| Payment terms presets and due date | `payment_terms` (CASH, NET7…NET60), `due_date` | ✅ UT:credit |
| Credit check on posting (balance + pending orders + new) → block or warn/approve; optional overdue-days block; live credit position on screen | `check_credit()`; `customers.block_when_overdue_days`; SalesDocEditor credit panel | ✅ AT-5, UT:credit |
| POS: image grid, category tabs, scan bar, cart, walk-in default, hold/park/resume, shortcuts | `pos/PosPage.tsx` | ✔ |
| Payment panel (methods, split, tendered, change); Pay & Post in one transaction then print | `pos_pay_and_post()`; `payments/PaymentPanel.tsx` | ✅ SM |
| Hubtel MoMo prompt with live status; receipt posts on success | `hubtel-receive-money`, `hubtel-callback`; `payments/MomoPrompt.tsx` | ✅ AT-11 (callback) |
| Till sessions: float, close by denominations, variance, Z-report | `open_till`, `close_till` [0008]; `pos/TillsPage.tsx` | ✅ SM |
| Returns/credit notes (restock, refund or credit), voids with reason + approval, delivery notes | `post_credit_note`, `void_invoice`, `delivery_notes`; `sales/salesDocs.tsx` | ✅ SM |
| Online orders: status flow, link to fleet job, convert to invoice, manager SMS + in-app, customer SMS per stage | `online_orders`, `online_order_set_status`, `convert_online_order`, `place_online_order` [0020]; `sales/OnlineOrders.tsx` | ✅ SM |
| Printing: choose A4/80/58 at print time, remember per user+branch; with/without tax breakdown; exempt certificate line; tax-inclusive note; logo, branch, TIN, QR to pay page, bank/MoMo, terms, signatures; @page CSS + PDF | `components/ui/PrintLayout.tsx`, `PrintDialog.tsx`, `lib/print.ts`, `lib/docPdf.ts`; `public_invoice()` + `/portal/pay/:token` | ✔ (AT-16 is a visual check – no automated test) |

## 7. Payments

| Requirement | Where | Status |
|---|---|---|
| Receipts: customer, branch, date, method, reference, amount, deposit account, notes | `receipts`, `save_receipt`, `post_receipt` [0009]; `payments/ReceiptEditor.tsx` | ✅ SM |
| Allocation oldest-first or manual, partial, remainder = customer credit | `allocate_receipt()`, `receipt_allocations` | ✅ SM |
| Advances to Customer Advances, applied (Dr Advances / Cr AR), refunded with approval, on card and statement | `apply_advance()`, `refund_advance()`, `v_customer_advances`; `PaymentsPages.tsx AdvancesPage` | ✅ AT-9 |
| Print receipt and SMS receipt automatically | ReceiptEditor print; `enqueue_sms('payment_received')` in posting | ✔ |
| Draft → posted; reversal with reason + approval re-opens invoice | `reverse_receipt()` | ✅ SM |
| Cheque capture (all fields, post-dated, scan, planned invoices) | `cheques`, `record_cheque()`; `cheques/ChequesPage.tsx RecordCheque` | ✅ AT-8 |
| States Received → Deposited → Cleared/Bounced, Replaced, Cancelled | `deposit_cheque`, `clear_cheque`, `bounce_cheque`, `replace_cheque`, `cancel_cheque`, `cheque_events` | ✅ AT-8 |
| Pending cheques don't touch invoice/statement; memo panel | balances exclude cheques; CustomerCard tile, invoice panel | ✅ AT-8 |
| Daily due alerts (dashboard, notifications, register, optional SMS) | `run_cheque_due_alerts()` cron 07:00; `dashboard_summary()` | ✅ AT-8 |
| Mark cleared → receipt Dr Bank / Cr AR, allocation, statement line, SMS | `clear_cheque()` | ✅ AT-8 |
| Mark bounced → no AR; re-bill charges; SMS; bounced count; block after N | `bounce_cheque()`, `block_cheques_after_bounces` | ✅ AT-8 |
| Cheque register report with filters | *Cheques* list (status, due, bank, customer, branch) | ✔ |
| Hubtel Online Checkout per invoice (portal, SMS, email, printed QR), part amounts | `hubtel-checkout` (JWT or public token), `hubtel_create_transaction`, `hubtel_create_public` [0022] | ✅ SM (public payment) |
| Receive Money prompt at POS and invoice | `hubtel-receive-money`; `MomoPrompt` | ✔ |
| Callback: verify, look up by client reference, post idempotently | `hubtel-callback` (token), `hubtel_apply_callback()` (unique `client_reference`) | ✅ AT-11 |
| Status check job for missing callbacks | `hubtel-status-check` (cron */5), `hubtel_pending_for_check()` | ✔ |
| Transaction log (request, response, status, amount, fees, invoice) | `hubtel_transactions`, `hubtel_record_request()`; *Payments → Hubtel* | ✔ |
| Fees to expense; settlement reconciliation report | `HUBTEL_CHARGES` posting; HubtelPage settlement table | ✔ |
| HUBTEL_MODE=mock simulates success/failure | `_shared/payments.ts mockSettle`, `_shared/hubtel.ts hubtelMode` | ✔ |
| Issued cheques register (Issued → Presented → Cleared/Returned) | `issued_cheques`, `set_issued_cheque_status()`; `purchasingDocs.tsx IssuedChequesPage` | ✅ SM |

## 8. Purchasing and vendor payments

| Requirement | Where | Status |
|---|---|---|
| 8.1 Requisition, manager approval, from below-reorder | `purchase_requisitions`, `approve_requisition`, `requisition_from_reorder`, `requisition_to_po` | ✅ SM |
| 8.2 PO with states Draft → Approved → Sent → Partially received → Received → Closed | `purchase_orders`, `approve_po`, `send_po`, `close_po`, trigger-maintained totals | ✅ SM |
| 8.3 GRN against PO, partial, bin per line, serials/batches, Dr Inventory / Cr GRNI, average cost | `grns`, `post_grn()`; GRN editor *Fill from PO* | ✅ SM |
| 8.4 Landed costs by value/quantity updating average cost | `landed_costs`, `post_landed_cost()` | ✅ SM |
| 8.5 Vendor bill, three-way match warnings, recoverable input VAT/NHIL/GETFund, direct service/expense bills | `vendor_bills`, `post_vendor_bill()` (`match_warnings`) | ✅ SM |
| 8.6 Vendor payment (cash/bank/MoMo/cheque), allocation, WHT certificate + payable, approval above threshold | `post_vendor_payment()`, `wht_certificates`, approval rule `VENDOR_PAYMENT` | ✅ SM |
| 8.7 Debit notes reduce stock and payable | `post_debit_note()` | ✅ SM |
| Reports: purchase register, by vendor/product/branch, open POs, GRNI, vendor statement, AP aging, payment schedule | PO/GRN/bill lists with filters; `rpt_purchase_analysis`, `rpt_grni`, `rpt_vendor_statement`, `v_vendor_aging`, `rpt_payment_schedule` | ✅ SM |

## 9. Finance, accounting and Ghana taxes

| Requirement | Where | Status |
|---|---|---|
| Every operational posting creates a balanced, branch-tagged journal | `gl_post()` [0005] from every posting function | ✅ AT-1, AT-18 |
| Chart of accounts: hierarchy, types, sub-type, cash/bank and control flags | `accounts` [0005]; *Finance → Chart of accounts* | ✔ |
| Seeded Ghana SME chart incl. VAT/NHIL/GETFund, input taxes, WHT payable/receivable, advances, cheques pending (memo), inventory, GRNI, COGS, adjustments, driver allowances, fuel, maintenance, Hubtel and bank charges | `seed_org_defaults()` [0021] | ✅ |
| Manual journals Draft → Validated → Posted, deferred balance constraint, attachments, branch per line | `validate_journal`, `post_journal`, `journals_balanced` constraint trigger; `finance/financeDocs.tsx` | ✅ AT-12 |
| Recurring, reversing journals; opening balances wizard | `recurring_journals`, `run_recurring_journals`, `run_auto_reversals`, `reverse_document`; `post_opening_balances`, customer/vendor opening; `finance/OpeningBalances.tsx` | ✅ SM |
| Editable auto-posting map; source ↔ journal links | `posting_rules`; *Settings → Posting rules*; `journals.source_type/source_id` | ✔ |
| Fiscal years/periods soft-close and lock | `fiscal_periods.status`, `set_period_status`, `assert_period_open` | ✅ SM |
| Expenses (account, branch, vendor, tax, paid from, receipt photo, approval) | `expenses`, `post_expense()` (approval `EXPENSE`); attachments | ✅ SM |
| Petty cash per branch (float, top-up, vouchers) | `bank_accounts.kind = petty_cash`; `finance/FinancePages.tsx PettyCashPage` | ✔ |
| Bank/MoMo accounts and transfers | `bank_accounts`, `account_transfers`, `post_account_transfer` | ✅ SM |
| Bank reconciliation (import, auto-match, manual, post unmatched) | `bank_statements`, `auto_match_statement`, `match_statement_line`, `post_statement_line`, `complete_reconciliation`; `finance/BankReconciliation.tsx` | ✅ SM |
| Budgets with budget vs actual | `budgets`, `rpt_budget_vs_actual`; *Finance → Budgets* | ✔ |
| Taxes in effective-dated `tax_rates`, grouped by tax class | `tax_rates`, `tax_groups`, `effective_tax_rates()`; `taxes/TaxesPage.tsx` | ✅ UT:tax |
| Act 1151 defaults (15/2.5/2.5 same base, no COVID levy, recoverable) | [0021] | ✅ AT-1 (A-01 CONFIRM) |
| Worked example 1,000 → 1,200 as unit test | `src/tests/tax.test.ts`, AT-1 | ✅ |
| Tax classes; customer exemption with certificate | `tax_class`, `customers.is_tax_exempt` | ✅ AT-3 |
| Tax-inclusive back-calculation; per-invoice or per-line rounding | `calc_document()`, `tax_rounding` setting | ✅ AT-2, UT:tax |
| Discounts before tax | `calc_document()` | ✅ AT-4 |
| WHT for vendors and customers | vendors ✅; customers ◐ (account 1220 + clearing-account method, A-07) | ◐ |
| Output/input registers and monthly return per branch | `rpt_output_tax_register`, `rpt_input_tax_register`, `rpt_tax_return` | ✅ SM |
| E-VAT readiness via adapter, disabled | `src/lib/tax/adapter.ts`; structured invoice data | ✔ |

## 10. Fleet

| Requirement | Where | Status |
|---|---|---|
| Vehicles (all fields, documents, photos, statuses, current issue) | `vehicles`, `vehicle_documents`, `current_issue_id` [0012]; `fleet/FleetPages.tsx` | ✔ |
| Drivers linked to employees, licence data, alerts at 30/14/7 days, expired licence cannot be assigned | `drivers`, `run_expiry_alerts()`, `assign_job()` check | ✅ SM |
| Job types; rate cards by type/route/distance/vehicle with customer charge and effective dates; default + override with permission and reason | `rate_cards`, `match_rate_card()`, `trg_job_defaults` | ✅ SM |
| Job order fields and status flow; only verified jobs count | `job_orders`, `job_order_items`, `assign_job`, `driver_job_action`, `verify_job`; `fleet/fleetDocs.tsx` | ✅ AT-13 |
| Waybill per job, printable and digital; SMS with expiring tokenised link; accept, POD (name, phone, signature, photos, GPS, time); signed PDF stored | `waybills` (hashed token), `issue_waybill`, `waybill_view`, `resend_waybill_link` [0022]; `waybill-link` (token uploads); `driver/DriverPages.tsx` | ✅ SM |
| Earnings ledger; month-end payout per branch with deductions; approval Dr Driver Allowances / Cr Driver Payable; mark paid; printable and SMS statements | `driver_earnings`, `run_driver_payout`, `approve_driver_payout`, `pay_driver_payout`; PayoutDetail print | ✅ AT-13 (Hubtel send-money payout ○ optional) |
| Fuel requests/issues with approval; km/l, cost/km, anomalies | `fuel_logs`, `request_fuel` [0022], `issue_fuel`, `rpt_fuel_efficiency` | ✅ SM |
| Issue reporting by driver/manager; Blocking → Off Road | `vehicle_issues` triggers, `report_vehicle_issue` | ✅ AT-14 |
| Work orders (parts/labour, cost, downtime) → expense/bill; completion → On Road | `work_orders`, `start_work_order`, `complete_work_order` | ✅ SM |
| Preventive schedules with due alerts | `maintenance_schedules`, alerts in `run_expiry_alerts()` | ✔ |
| Fleet dashboard | `FleetDashboard` | ✔ AT-14 data |

## 11. SMS and notifications

| Requirement | Where | Status |
|---|---|---|
| Templates with placeholders and branch override; queue; log with segments, cost, provider id, status, DLR, retries | `sms_templates`, `sms_queue`, `sms_log`, `render_template`, `sms_segments` [0015] | ✅ UT:sms, SM |
| send-sms processes queue every minute via pluggable provider | `send-sms`, `_shared/sms.ts`, `_shared/hubtel.ts` | ✔ |
| 233 normalisation, sender ID, STOP opt-out, quiet hours | `normalize_gh_phone()`, `sms_optouts`, `sms_opt_out()` via `sms-worker`, `enqueue_sms()` | ✅ UT:sms |
| Event toggles, test send, usage and monthly cost | *SMS → Templates* (active, test), `rpt_sms_usage`, SMS page stats | ✔ |
| Events: invoice, payment, advance, cheques, reminders (N days before, overdue 1/7/30), statement link, birthdays 08:00, campaigns with segments/preview/schedule/results, surveys (NPS + 5), operational alerts, OTP | templates seeded [0021]; `run_payment_reminders`, `run_birthday_sms`, `preview_campaign`, `launch_campaign`, `run_scheduled_campaigns`, `send_survey`/`submit_survey` | ✅ SM |
| Direct SMS from customer, employee and driver cards, logged | `send_direct_sms()`; `DirectSmsButton` on CustomerCard, EmployeeCard, Drivers list | ✔ |
| In-app bell with unread count via Realtime, deep links, per-event preferences | `notifications`, `notification_prefs`; `NotificationBell`, *Settings → Notifications* | ✔ (email ○ optional) |

## 12. Portals

| Requirement | Where | Status |
|---|---|---|
| Customer OTP login (6 digits, 5 min, 5 attempts, cooldown, phone/IP limits) and design choice documented | `otp_create`/`otp_check` [0015], `otp-request`, `otp-verify`; ARCHITECTURE §8 | ✅ AT-15 |
| Each contact's phone gets a login | `portal_identities.contact_id`; `customer_contacts.portal_enabled` | ✔ |
| Home tiles; invoices + PDF + pay full/part; payments; statements (summary/detailed, PDF); proformas (view, accept); tickets (category, invoice/serial, thread, rating); surveys; profile change request | `portal_*` functions [0020]; `portal/PortalPages.tsx`; `request_profile_change`/`decide_profile_change` | ✔ (photo upload from the portal on tickets ◐: staff attach files) |
| Online store: images, tier price, availability (in/low/out), cart, branch/delivery, OTP checkout, pay online or on delivery, creates order + manager SMS | `shop_catalog`, `shop_product` [0022], `place_online_order`; `shop/ShopPages.tsx` | ✅ SM |
| Driver portal: jobs, accept, waybill, start, POD, issue, fuel, earnings, payouts; token link before login | `driver/DriverPages.tsx`, RLS `portal_driver` | ✔ |
| Employee records separate from users (all fields, documents, history) | `employees`, `employee_documents`, `employee_history` [0013]; `hr/HrPages.tsx` | ✔ |
| Check-in/out on phone or kiosk (server time, geofence, selfie), shifts with grace, flags, auto-close, HR corrections with audit | `attendance_punch`, `auto_close_attendance`, `correct_attendance`, `attendance_corrections`; `staff/StaffPages.tsx`, `attendance/AttendancePages.tsx KioskPage` | ✅ SM |
| Leave requests and approvals; holidays | `leave_requests`, `decide_leave`, `holidays` | ✅ SM |
| Monthly report, approve and lock, export, share | `rpt_attendance_month`, `close_attendance_month`; MonthlyAttendancePage | ✅ SM |
| Staff see own attendance and documents | RLS `portal_employee`; StaffHistory, StaffDocuments | ✔ |

## 13. CRM and tickets

| Requirement | Where | Status |
|---|---|---|
| Lead fields | `crm_leads` [0014] | ✔ |
| Kanban with @dnd-kit, stage log, Lost needs reason, column count + value, list/filter views | `move_lead()`, `crm_stage_history`; `crm/CrmPages.tsx` | ✅ SM |
| Activities with due dates and reminders on a timeline | `crm_activities`, `run_crm_reminders()` | ✔ |
| Convert Won lead to customer, create proforma | `convert_lead()` | ✅ SM |
| CRM reports (pipeline, conversion by source/owner, win/loss, days to close, leaderboard) | `rpt_pipeline`, `rpt_crm_conversion`, `rpt_win_loss_reasons` | ✅ SM |
| Tickets from portal, staff, SMS reply (optional) | `create_ticket()`; portal + staff screens | ✔ (SMS-reply tickets ○) |
| Fields, statuses, assignee, linked invoice/serial/job | `tickets` | ✔ |
| Threaded replies, attachments, internal notes, SMS on staff reply | `ticket_messages`, `reply_ticket()`; `tickets/TicketsPages.tsx` | ✅ SM |
| SLA timers, escalation, satisfaction rating | `ticket_sla_policies`, `escalate_overdue_tickets`, `rate_ticket` | ✅ SM |
| Ticket reports | `rpt_ticket_sla` | ✅ SM |

## 14. Dashboards and reports

| Requirement | Where | Status |
|---|---|---|
| Upcoming payments first (cheques due buckets, invoices due) with one-click actions | `dashboard_summary()` [0017]; `dashboard/DashboardPage.tsx` | ✅ AT-8 |
| Today KPIs; alerts; charts; director league table | `dashboard_summary`, `rpt_branch_league` | ✔ |
| Report library with branch/date filters, PDF/XLSX/CSV export, print | `reports/registry.ts` (53 reports), `ReportsPages.tsx` | ✅ SM (every rpt_* runs) |
| Sales, daily cash, profitability, receivables, payables, inventory, finance, fleet, HR, CRM, director insights | see registry: `rpt_sales_daily`, `rpt_sales_by`, `rpt_discounts`, `rpt_daily_cash`, `rpt_invoice_aging`, `v_customer_aging`, `rpt_credit_utilisation`, `rpt_collections_forecast`, `rpt_trial_balance`, `rpt_profit_and_loss`, `rpt_balance_sheet`, `rpt_cash_flow_indirect`, `rpt_general_ledger`, `rpt_jobs`, `rpt_lateness_ranking`, `rpt_nps`, `rpt_revenue_trend`, `rpt_dso`, `rpt_rfm`, `rpt_cash_position` … | ✅ AT-17 |
| Scheduled report e-mail (optional) | — | ○ |

## 15. Branding, customization and settings

| Requirement | Where | Status |
|---|---|---|
| Company profile incl. logos, favicon, TIN, bank/MoMo, per-branch contacts | `organizations`, `branches`; *Settings → Company / Branding / Branches* | ✔ |
| Theme in CSS variables; mode, font, radius, density, login text; WCAG AA contrast check with live preview | `lib/theme.ts` (`themeContrastIssues`), `settings/SettingsPage.tsx BrandingSettings` | ✔ |
| Document designer (header/footer, terms, signatures, watermark, default format) | `documents` setting; *Settings → Documents* | ◐ field show/hide and margins use defaults |
| Number sequences per type and branch | `number_sequences`; *Settings → Numbering* | ✔ |
| Business rules (discount limit, credit mode, negative stock, clearing days, thresholds, recalc mode, rounding, OTP, geofence, reminders) | `settings` + `approval_rules` + branch fields; *Settings → Business rules / Approval rules / Branches* | ✔ |
| Localisation; i18n file | `localisation` setting; `src/lib/i18n` | ◐ A-38 |
| Integrations (Hubtel mode, merchant, sender, test) | *Settings → Integrations* (email/webhooks ○ optional) | ✔ |
| Onboarding wizard | `settings/OnboardingWizard.tsx`; dashboard prompt | ✔ |

## 16. Market-ready extras

| # | Where | Status |
|---|---|---|
| 16.1 Audit trail with before/after, login history, filterable viewer | `audit_log` trigger on all writes [0003], `login_history`, `record_login`; `AuditLogPage`, `AuditPanel` | ✔ |
| 16.2 Global search Ctrl/Cmd+K | `global_search()` [0017]; `components/layout/GlobalSearch.tsx` | ✅ SM |
| 16.3 Barcode scanning (USB, camera) at POS, counts, GRN; labels per product or GRN | `lib/barcode.ts`; `lib/labels.ts` (Code 128); ProductCard, GRN | ✅ UT:labels |
| 16.4 PWA with offline POS queue and conflict review | `vite.config.ts` (vite-plugin-pwa), `lib/offlineQueue.ts`, `pos_pay_and_post(offline_ref)` | ✅ SM (idempotent offline ref) |
| 16.5 Attachments everywhere (private, signed URLs) | `attachments`, `AttachmentsPanel`; storage policies | ✔ |
| 16.6 TOTP 2FA for SA/Director/Accountant; session timeout; forced password change | `auth/MfaPage.tsx`, `RequireStaff`, AppShell idle timer, `must_change_password` | ✔ (A-25) |
| 16.7 Loyalty points (optional) | earn on posting; shown in portal and card | ◐ A-15 |
| 16.8 Promotions with dates (optional) | `promotions`, `tier_price()`; *Price lists → Promotions* | ✔ |
| 16.9 Data health checks page | `data_health_checks()`; DataHealthPage | ✅ AT-18 |
| 16.10 Comments with @mentions | `comments`, `CommentsPanel` (mentions notify) | ✔ |
| 16.11 Demo toggle and reset | `inventorypro.seed_demo`, `reset_demo()`; *Settings → Demo data* | ✅ SM |
| 16.12 Tooltips, What's new, per-role quick-start guides | field hints, `changelog_entries`, *Settings → What's new*, `docs/user-guides/` | ✔ |
| 16.13 Keyboard-first POS | `PosPage` (`useHotkeys`) | ✔ |
| 16.14 Full backup export (per table, CSV zip) | `backup_tables()`; ImportExportPage *Full backup* (CSV + JSON zip); `docs/BACKUP.md` | ✔ |

## 17. Database design rules

| Requirement | Where | Status |
|---|---|---|
| uuid keys; org/branch/audit columns; snake_case | all migrations | ✅ |
| Header/line pairs with status, doc_no, posted_at/by, reversal_of_id | sales, purchasing, stock, finance documents | ✅ |
| Indexes on FKs, (branch_id, doc_date), status, phones; trigram on product/customer names | index statements in each migration | ✔ |
| Key table groups | all listed tables exist (146 tables) | ✅ |
| Minimum RPCs (post_invoice … bootstrap_super_admin), row locks FOR UPDATE | present; `select … for update` on balances/invoices | ✅ |
| Triggers: ledger→balances, immutability, audit, updated_at, journal balance (deferred), cost→recalc queue, issue→vehicle status | [0003] [0005] [0006] [0007] [0012] | ✅ AT-12, AT-14 |
| Views with security_invoker | `v_*` [0016] | ✅ RLS |
| RLS on every table + helpers; staff/portal scopes; RLS tests | [0003] [0018] [0022]; `rls_test.sql` (fails if any table lacks RLS) | ✅ RLS, AT-10 |
| Storage buckets and policies | [0019] [0022] | ✔ |
| Realtime publication | [0019] | ✔ |
| Cron jobs (Africa/Accra) | [0019] | ✔ |

## 18. Non-functional requirements

| Requirement | Where | Status |
|---|---|---|
| Security: RLS, Edge Functions verify JWT + permissions, idempotent callbacks, OTP/login rate limits, zod + constraints, never trust client totals, signed expiring links, no secrets in repo | ARCHITECTURE §11; `ResourceForm` zod schemas; `_shared/supabase.ts requireCaller` | ✅ |
| Mobile-friendly (360 px, 44 px targets, tables → cards, POS for 10" tablet, PWA portals) | Tailwind responsive classes, `min-h-touch`, DataTable mobile cards | ✔ |
| Performance (server paging/filter/sort, fast search with trigram, SQL reports, lazy thumbnails) | `lib/table.ts`, trigram indexes, `loading="lazy"` | ✔ |
| Reliability (all-or-nothing posting, SMS/payment retries + dead letter, error boundaries, toasts, skeletons, empty states) | posting RPCs; `sms_mark_result`; `ErrorBoundary`, sonner, `Skeleton`, `EmptyState` | ✔ |
| Usability (consistent document screens, confirmations, pills, breadcrumbs, branch always visible) | `DocEditor`, `ConfirmDialog`, `PageHeader` crumbs, top bar | ✔ |
| Accessibility (contrast, keyboard, labels, focus) | theme contrast check, labelled inputs, focus rings | ✔ |
| Code quality: strict TS, ESLint + Prettier, Vitest calculators, SQL tests, build passes | `.eslintrc.cjs`, `.prettierrc`, `src/tests/*`, `supabase/tests/*` | ◐ A-40 (npm build/lint to be run after install) |

## 19. Deliverables

| Requirement | Where | Status |
|---|---|---|
| InventoryPro.zip with the listed tree | repository root | ✅ |
| `.env.example` frontend vars + commented secrets | `.env.example` | ✅ |
| seed.sql contents (org, 3 branches with bins + In-Transit, roles, taxes, CoA, posting rules, payment methods/terms, tiers + rules, sequences, templates, CRM stages, walk-ins, 10 customers incl. exempt, 5 vendors, 30 products with images/costs/prices/serials, opening stock, 3 vehicles, 3 drivers, rate card, 5 employees with shifts, guarded demo transactions) | `supabase/seed.sql` + `seed_org_defaults()` | ✅ AT-18 |
| README sections 1–9 | `README.md` | ✅ |

## 20. Acceptance tests

| Test | Covered by |
|---|---|
| 1 Standard invoice 1,000 → 25/25/150 → 1,200; journal balances | AT-1, UT:tax |
| 2 Tax-inclusive 120 → 100 + 2.50 + 2.50 + 15 | AT-2, UT:tax |
| 3 Exempt invoice, no tax lines, certificate printed | AT-3 (print: PrintLayout `taxExemptCert`) |
| 4 Cashier 3% walk-in → 1,164; 3.5% rejected via API; Dealer rejected | AT-4, UT:discount |
| 5 Credit 5,000 / 4,500 + 1,000 → block or approval | AT-5, UT:credit |
| 6 Dealer markup 115, Platinum margin 125, rounding | AT-6, UT:pricing |
| 7 Transfer ACC → KSI: −10, In-Transit 10, KSI unchanged until accept, SMS logged, journal links | AT-7 |
| 8 Pending cheque / cleared / bounced | AT-8 |
| 9 Advance 2,000 over two invoices reconciles | AT-9 |
| 10 Branch and customer isolation via API | AT-10, RLS |
| 11 Repeated Hubtel callback posts once | AT-11 |
| 12 Drafts don't move stock/GL; posting does; posted immutable | AT-12 |
| 13 3 verified jobs × 50 = 150; unverified excluded | AT-13, UT:payout |
| 14 Blocking issue → Off Road on dashboard | AT-14 |
| 15 OTP works, expires after 5 minutes, locks after 5 failures | AT-15 |
| 16 Every invoice/receipt prints on A4 and 80 mm with/without tax | Manual check — PrintLayout/PrintDialog (see `docs/user-guides/cashier.md` checklist) |
| 17 Daily cash method totals = posted receipts | AT-17 |
| 18 Ledger = balances, AR sub-ledger = control (health check on seed) | AT-18, SM |
