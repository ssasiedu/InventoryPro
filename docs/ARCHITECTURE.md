# InventoryPro – Architecture

InventoryPro is a multi-branch POS, inventory, finance, fleet, HR and CRM platform for Ghanaian
trading companies. The browser app is a Vite + React 18 + TypeScript SPA. All data, rules and
posting logic live in Supabase (Postgres 15+, Auth, Storage, Realtime, Edge Functions, pg_cron, pg_net).

```
┌────────────── Browser (PWA) ───────────────┐        ┌──────────── Supabase ─────────────────────────┐
│ Back office  /app/*   (staff, RLS by branch)│  REST  │ Postgres                                       │
│ POS          /app/pos (tablet, offline q.)  │◄──────►│  • tables (org_id, branch_id, RLS everywhere)  │
│ Customer     /portal  (OTP session)         │  RPC   │  • posting RPCs (security definer, 1 txn each) │
│ Shop         /shop    (public catalogue)    │        │  • triggers: ledger→balances, audit, immutab.  │
│ Driver       /driver  (OTP + job tokens)    │Realtime│  • views (security_invoker) + rpt_* functions  │
│ Staff        /staff   (OTP / kiosk PIN)     │◄───────│  • pg_cron → pg_net → scheduled-jobs fn        │
└─────────────────────────────────────────────┘        │ Edge Functions (Deno, hold all secrets)        │
                                                       │  hubtel-*, send-sms, sms-worker, otp-*,        │
                                                       │  waybill-link, scheduled-jobs                  │
                                                       │ Storage buckets (public + private/signed URLs) │
                                                       └────────────────────────────────────────────────┘
```

## 1. Layering rules

| Concern | Where it lives | Why |
|---|---|---|
| Authoritative totals, taxes, discounts, credit checks, stock checks | Postgres functions (`save_*`, `post_*`) | The client is never trusted. A direct API call gets exactly the same checks as the UI. |
| Ledgers (`stock_ledger`, `journal_lines`, `stock_balances`) | Written only by security-definer functions and triggers | RLS grants no insert/update/delete on these tables to any client role. |
| Immutability | `trg_block_posted_*` triggers | Posted headers/lines and ledger rows reject UPDATE/DELETE. Reversal is a new linked document (`reversal_of_id`). |
| Masters (customers, products, …) | Direct table writes through RLS | Permission-checked by `has_permission()` in policies; audited by trigger. |
| Secrets & outside calls | Edge Functions | Service-role key, Hubtel keys and OTP issuance never reach the browser. |
| Display maths (live preview of totals) | `src/lib/*` calculators | Same algorithm as SQL (unit-tested both sides) so the preview matches what the server posts. |

## 2. Data model overview

Every business table carries `org_id`, and `branch_id` where the record is branch-specific, plus
`created_at/by`, `updated_at/by`. Documents are header/line pairs with `status`, `doc_no`,
`posted_at`, `posted_by`, `reversal_of_id`.

Document states (`doc_status` enum): `draft → validated → posted`, or `cancelled` (with reason).
Document numbers are taken from `number_sequences` (per org, branch and document type, with prefix,
year and padding, e.g. `ACC-INV-2026-000123`). Invoices, receipts and journals get their number when
**posted**, so the posted sequence has no gaps (see ASSUMPTIONS A-03). Proformas, POs and transfers get
their number when saved, because they are sent to outside parties before posting.

Migrations (applied in name order):

| File | Contents |
|---|---|
| 0001_extensions | pgcrypto, pg_trgm (schema `extensions`), guarded pg_cron / pg_net, all enums |
| 0002_core | organizations, branches, warehouses, bins, profiles, RBAC tables, portal_identities, settings, number sequences, approval rules/approvals/log, audit log, login history, attachments, notifications, comments, import logs, changelog, payment terms |
| 0003_helpers | `auth_org_id()`, `user_branch_ids()`, `has_all_branches()`, `has_permission()`, `staff_row_ok()`, portal identity helpers, `require_permission()`, settings getters, `next_doc_number()`, audit/updated_at/immutability trigger functions, `begin_posting()`, approval engine, notifications |
| 0004_masters | tax rates/groups, price tiers, customers + contacts, vendors + contacts, categories, units, products, barcodes, pack units, images, reorder levels, price rules, prices, price/cost history, recalc queue, promotions |
| 0005_finance_core | accounts, posting rules, fiscal years/periods, bank/cash/MoMo accounts, journals + lines, deferred balance constraint, `gl_post()`, `gl_reverse()` |
| 0006_inventory | stock documents + lines, stock ledger → balances trigger, `stock_move()`, weighted-average cost, transfer receipts/discrepancies, stock counts, serial register, `post_stock_document`, `dispatch_transfer`, `accept_transfer`, count functions |
| 0007_pricing_tax | rounding, tier prices, `recalculate_prices`, price-change approval, manual prices, tax breakdown |
| 0008_sales | `calc_document()` tax engine, proformas, invoices, line serials, invoice taxes, discount overrides, till sessions, credit notes, delivery notes, online orders, `save_sales_invoice`, `validate_discount`, `check_credit`, `post_invoice`, `convert_proforma`, `void_invoice`, `post_credit_note`, `pos_pay_and_post`, tills |
| 0009_payments | receipts, allocations, refunds, cheques + events, Hubtel transactions, balance views, `post_receipt`, `allocate_receipt`, `apply_advance`, `refund_advance`, `reverse_receipt`, cheque lifecycle, `hubtel_apply_callback` |
| 0010_purchasing | requisitions, POs, GRNs, landed costs, vendor bills, vendor payments + allocations, WHT certificates, issued cheques, debit notes and their posting functions |
| 0011_finance_ops | fiscal year creation, period locks, manual/recurring/auto-reversing journals, opening balances, expenses, account transfers, bank statements & reconciliation, budgets, `reverse_document` |
| 0012_fleet | vehicles, documents, drivers, rate cards, job orders + items, waybills, proof of delivery, payouts + lines, earnings, fuel, issues, work orders, maintenance schedules and their functions |
| 0013_hr | shifts, employees, documents, attendance logs/corrections/months, leave, holidays, `attendance_punch`, `close_attendance_month`, `decide_leave` |
| 0014_crm_tickets | CRM stages, leads, history, activities, conversion; ticket SLA policies, tickets, messages, escalation, rating; surveys; profile change requests |
| 0015_sms | templates, campaigns, queue, log, opt-outs, OTP requests, `enqueue_sms`, segmenting, queue claim/mark, campaigns, OTP create/check, scheduled SMS jobs |
| 0016_views_reports | `v_*` views (security_invoker) and the sales, receivables, payables, inventory, finance and tax `rpt_*` functions |
| 0017_reports_dashboard | fleet, HR, CRM, SMS and executive reports, `dashboard_summary`, `data_health_checks`, `global_search` |
| 0018_rls | RLS on every table: generated staff policies from a permission map, hand-written policies, portal policies, column-level grants that hide PIN/token hashes, self-check |
| 0019_storage_realtime_cron | storage buckets + policies, Realtime publication, `invoke_edge_function` (Vault), pg_cron schedules |
| 0020_portal_admin | bootstrap, staff user admin, session payload (`my_session`), online store and portal functions, warranty lookup, demo reset, backup table list, `cancel_document` |
| 0021_org_defaults | permission catalogue, `seed_org_defaults` (roles, Ghana chart of accounts, posting rules, taxes, tiers, terms, approval rules, settings, SMS templates, CRM stages, SLA, survey, fiscal year), `create_branch` |
| 0022_additions | waybill re-send, driver fuel requests, store product page, public invoice payments, atomic master-data import, driver waybill and selfie storage policies |
| 0023_posting_flag | posting functions switch the posting flag on themselves (`begin_posting()`); `posting_active()` is true only while that posting function is running — works without superuser rights on hosted Supabase |
| 0099_privileges | must stay last: fixes `search_path`, revokes EXECUTE from `anon`/`public`, revokes internal helpers from `authenticated`, grants the token endpoints to `anon`, re-checks RLS |

## 3. Branch scoping and RLS

* `user_branches(user_id, branch_id, is_default)` lists a user's branches. Super Admin and Director
  hold the `branches.all` permission; `has_all_branches()` checks it.
* `user_branch_ids()` returns every branch of the org for all-branch users, otherwise the assigned set.
* Staff policy template (generated per table in 0017):
  `org_id = auth_org_id() AND (branch_id IS NULL OR has_all_branches() OR branch_id = ANY(user_branch_ids())) AND has_permission('<module>.view')`.
  Write policies also require `<module>.edit` and, for documents, `status = 'draft'`.
* Portal identities live in `portal_identities(user_id, kind, customer_id | driver_id | employee_id)`.
  Portal policies use `auth_customer_id()`, `auth_driver_id()`, `auth_employee_id()`.
* `supabase/tests/rls_test.sql` signs in as a Kumasi cashier and as a portal customer and proves
  that reads and writes of other branches' and other customers' rows return nothing or fail.

The selected branch in the UI (`useBranchStore`, persisted per user in `profiles.selected_branch_id`)
is only a *filter*; the database enforces the boundary.

## 4. Posting engine

Every posting function:
1. `require_permission(...)`.
2. Locks the header `FOR UPDATE` and checks the state transition.
3. Checks the fiscal period is open (`assert_period_open(org, date)`).
4. Runs business checks (discount, credit, stock availability with `FOR UPDATE` on `stock_balances`,
   below-cost selling, serials). If an approval rule fires, it creates the approval request and
   **returns** `{status:'approval_required'}` without raising, so the request is not rolled back.
5. Writes stock ledger lines. The trigger `trg_stock_ledger_apply` updates `stock_balances` and stamps
   the running quantity and value.
6. Builds the journal through `gl_post()` using `posting_rules` (an editable map from account role to
   account). A deferred constraint trigger rejects any posted journal whose debits ≠ credits.
7. Stamps `posted_at/by` and the document number, writes audit/notification/SMS queue rows.

Auto-posting map (defaults, editable under Settings → Posting rules):

| Event | Entry |
|---|---|
| Sales invoice | Dr AR (grand total) / Cr Sales (taxable) / Cr VAT Output / Cr NHIL Payable / Cr GETFund Payable |
| Sales cost | Dr COGS / Cr Inventory (average cost) |
| Receipt | Dr Cash / Bank / MoMo clearing / Card clearing — Cr AR |
| Advance | Dr Cash/Bank — Cr Customer Advances; application: Dr Customer Advances — Cr AR |
| Cheque cleared | Dr Bank — Cr AR (nothing posts while pending/deposited) |
| Hubtel fee | Dr Hubtel Charges — Cr MoMo clearing |
| Credit note | Dr Sales Returns + taxes — Cr AR; restock: Dr Inventory — Cr COGS |
| GRN | Dr Inventory — Cr GRNI |
| Landed cost | Dr Inventory — Cr Landed Cost Clearing (or AP when billed) |
| Vendor bill | Dr GRNI / expense + Dr Input Taxes Recoverable — Cr AP |
| Vendor payment | Dr AP — Cr Bank/Cash/MoMo, Cr WHT Payable (deducted) |
| Stock adjustment | Dr/Cr Inventory — Cr/Dr Inventory Adjustments |
| Driver payout | Dr Driver Allowances — Cr Driver Payable; paid: Dr Driver Payable — Cr Cash/Bank |
| Expense | Dr expense (+ input tax) — Cr paid-from account |

## 5. Ghana tax engine

* `tax_rates(code, rate, effective_from, effective_to, output_account_id, input_account_id)` and
  `tax_groups` + `tax_group_rates`. Seeded under the VAT Act, 2025 (Act 1151), effective 1 Jan 2026:
  VAT 15 %, NHIL 2.5 %, GETFund 2.5 % on the same taxable value (20 % effective). No COVID levy.
* Groups: STANDARD (VAT+NHIL+GETFund), ZERO (0 %), EXEMPT (none). A customer exemption forces EXEMPT.
* The invoice discount is spread across lines pro rata, so each tax group gets its own taxable base.
  Tax is rounded once per invoice per tax code by default (setting `tax_rounding = invoice|line`).
* Tax-inclusive tiers: `taxable = gross ÷ (1 + Σ rates)`.
* The rates used are those effective on the document date, and each line of `sales_invoice_taxes`
  stores the rate it used, so historic invoices never change.
* E-VAT readiness: `tax_authority_adapter` setting + `einvoice_submissions` table; `src/lib/tax/adapter.ts`
  defines the interface (disabled by default).

## 6. Inventory

* Branch → warehouse → bin. Each branch has an `IN_TRANSIT` warehouse/bin (type `in_transit`).
* `stock_ledger` is append-only. `stock_balances(product, bin, qty, reserved_qty, value)` is maintained
  only by the ledger trigger.
* Weighted average cost is company-wide (`products.avg_cost`). It is recomputed on goods receipts,
  landed costs and positive adjustments that carry a unit cost, and logged in `cost_history`. Outbound
  movements are valued at the current average.
* Inter-branch transfer: `dispatch_transfer` moves source bin → In-Transit bin of the source branch,
  creates the waybill (and optional job order) and queues SMS/notification for the receiving managers.
  `accept_transfer` moves In-Transit → destination bin per line (partial allowed). Shortages and
  damages create `transfer_discrepancies` and a linked negative adjustment out of In-Transit.

## 7. Payments, cheques and Hubtel

* Receipts are allocated to invoices (`receipt_allocations`). An unallocated remainder stays as a credit
  on AR (customer credit). Advances post to Customer Advances and are applied with `apply_advance`.
* Cheques have their own table and lifecycle. Pending or deposited cheques create **no** receipt, no
  GL entry and no statement line. They appear only in memo panels and on dashboards.
  `clear_cheque` creates and posts the receipt with the planned allocation.
* Hubtel: `hubtel_transactions.client_reference` is UNIQUE. `hubtel_apply_callback` locks the row,
  returns early if a receipt already exists, and is the only path that posts MoMo/checkout receipts.
  That makes repeated callbacks idempotent. `HUBTEL_MODE=mock` makes the Edge Functions simulate
  success and failure (MoMo numbers ending in `0000` fail; everything else succeeds immediately with a 1% fee), so demos never touch real money.
* Public “pay this invoice” links (QR on the printout) carry the invoice's unguessable `public_token`;
  `hubtel-checkout` / `hubtel-receive-money` accept the token instead of a JWT and create the
  transaction through the service-role-only `hubtel_create_public()`.
* Live mode is used only when the `HUBTEL_MODE=live` secret **and** the organisation's
  *Settings → Integrations → Live* both say so; otherwise the functions fall back to mock.

## 8. Portal OTP login – design choice

**Choice: our own Edge Functions (`otp-request`, `otp-verify`) issuing a normal Supabase session.**

Supabase Auth phone OTP with a Send-SMS hook would send through Hubtel. It does not let us enforce
*exactly* "5 attempts then lock", per-IP rate limits, or a resend cooldown, and it ties portal identity
to Auth's phone uniqueness. Business contacts of one customer need separate logins linked to the same
customer, and one phone may be both a contact and a driver.

Flow:
1. `otp-request` calls `otp_create()`, which normalises the phone, enforces a cooldown (60 s), 5 requests/hour
   per phone and 20/hour per IP, stores `crypt(code)` with a 5-minute expiry in `otp_requests` and queues the
   SMS. The function then drains the SMS queue immediately so the code arrives in seconds. The answer is the
   same whether or not the number is registered (no customer discovery).
2. `otp-verify` calls `otp_check()` (5 wrong attempts lock the code). On success it finds or creates one Auth
   user per phone and portal, `<portal>-<phone>@portal.invalid` (synthetic address, no mailbox), rotates its
   password to a 32-byte random secret, signs in server-side and returns the access/refresh tokens.
   The browser calls `supabase.auth.setSession()`. The password is never shown and changes on every
   login.
3. `portal_identities` links the Auth user to customer/contact, driver or employee. RLS uses it.

## 9. SMS

`enqueue_sms(event, phone, vars, ...)` renders `sms_templates` (branch override first) and checks the
event toggle, the customer's opt-in/opt-out and quiet hours (marketing only). It then inserts into
`sms_queue`. `send-sms` (pg_cron every minute) claims a batch with `FOR UPDATE SKIP LOCKED` in
`sms_claim_batch()` and sends through `_shared/sms.ts` → `_shared/hubtel.ts` (mock or live). `sms-worker`
receives the provider's delivery reports and inbound replies (STOP opts the number out).
`scheduled-jobs` can run any background job on demand (external schedulers, “Run due now” buttons).
It writes to `sms_log`, retrying with backoff up to 5 times before moving the message to `dead`.
Segments are computed GSM-7 vs UCS-2 (160/153 vs 70/67).

## 10. Frontend

* `src/features/<module>` holds screens, hooks and module-local components.
* Data access goes through `@tanstack/react-query`. Lists use server-side paging/sorting/filtering via
  PostgREST `range()` and the shared `DataTable`, with a column chooser and CSV/XLSX/PDF export of the
  current filter.
* Session and branch selection: `src/stores/session.tsx` (React context fed by the `my_session()` RPC:
  profile, permissions, branches, settings). The selected branch is persisted to
  `profiles.selected_branch_id` through `set_selected_branch()`.
* Screens are built from three frameworks in `src/features/_framework`: `ResourcePage` (config-driven
  master lists + drawer forms), `DocEditor`/`DocList` (header + lines grid + status bar whose actions call
  posting RPCs) and `Panels` (attachments, comments, audit).
* Money: `src/lib/money.ts` uses integer pesewas (`bigint`) and never JS floats for arithmetic.
* Printing: `PrintLayout` + `@page` CSS for A4, 80 mm and 58 mm, with tax breakdown or tax-inclusive
  layouts; PDFs generated in the browser with jsPDF + autotable (`src/lib/docPdf.ts`) for download and
  the Web Share API. Code 128 shelf and GRN labels: `src/lib/labels.ts`.
* PWA: `vite-plugin-pwa` caches the shell, the catalogue and prices. Offline POS sales queue in
  IndexedDB (`src/lib/offlineQueue.ts`) with temporary numbers `OFF-<device>-<n>`. They sync
  through `pos_pay_and_post`, and stock/price conflicts are shown for resolution.
* i18n: `src/lib/i18n/en.ts` holds all UI strings; `t()` helper.

## 11. Security summary

* RLS on every table (asserted by `supabase/tests/rls_test.sql`, which fails if any public table lacks RLS).
* Edge Functions resolve the caller from the JWT (`_shared/supabase.ts → requireCaller`, which calls
  `my_session()` as that user) and check permissions; payment functions call SQL as the user so the
  same RLS and permission checks apply. The service-role key exists only inside Edge Functions.
* Hubtel callbacks: shared-secret token in the callback URL (`HUBTEL_CALLBACK_TOKEN`); the amount and
  reference are cross-checked against the stored transaction before posting; posting is idempotent.
* Waybill links: random 32-byte tokens, stored hashed, with expiry, scoped to a single job.
* Private buckets are served via signed URLs only.
* TOTP 2FA (Supabase MFA) is required for the roles in the `mfa_required_roles` setting (Super Admin,
  Director, Accountant) by the `RequireStaff` route guard, which sends the user to enrol/verify before any
  staff screen loads. (Server-side `aal2` enforcement is a recommended hardening step – ASSUMPTIONS A-25.)
* Master-data imports run in one transaction as the caller (`import_rows`, security invoker), so RLS write
  policies apply and a single bad row rolls back the whole file.
