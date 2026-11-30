# InventoryPro

Multi-branch point of sale, inventory, finance, fleet, HR and CRM for Ghanaian trading companies — built on **Vite + React 18 + TypeScript (strict) + Tailwind** and **Supabase** (Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron/pg_net).

Postgres is the system of record: every posting (invoices, receipts, cheque clearing, stock documents, transfers, journals, payouts) runs inside one transactional, permission-checked SQL function; RLS scopes every row to the organisation, the user's branches and their permissions. The browser never writes a ledger, balance or journal table and never computes an authoritative total.

> **Before you go live, read [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md)** — it lists every decision taken where the brief was open, and the items you must confirm (tax rates, public holidays, Hubtel endpoints).

---

## 1. Product overview and features by module

| Module | What you get |
|---|---|
| **Branches & access** | ACC / KSI / TML branches, each with warehouse, bins (Receiving, Main Store, Sales Floor, Damaged) and an In-Transit location; branch switcher with *All branches* for Super Admin/Director; selected branch persisted per user and applied to every list, report, lookup and available-qty column. Data-driven roles and permissions editable in Settings. Generic approval engine (rules, thresholds, approver permission, comments, log; no self-approval). |
| **Masters** | Customers (individual/business, contacts with portal access, tier, credit limit and mode, terms, tax exemption with certificate, WHT, tags, SMS opt-in) with a full customer card; vendors with card; products (SKU, barcodes, pack sizes, category, brand, unit, tax class, serial tracking, per-branch reorder levels, several images with thumbnails). Import/export for every master (template → upload → dry run with row errors → one-transaction commit, upsert by code). |
| **Pricing** | Four tiers (General, Dealer, Platinum, Special) computed from weighted-average cost: markup %, margin %, fixed add-on or manual; rounding rules; tax-inclusive or exclusive; category/product overrides; automatic recalculation on cost change or approval queue; price history; promotions with dates; Price List Manager grid. |
| **Inventory** | Bin-level stock maintained only by triggers on an append-only stock ledger; draft → validated → posted → (reversed) for every document; adjustments with reason codes and value-based approval; bin-to-bin transfers; inter-branch transfers with dispatch to In-Transit, waybill, optional fleet job, SMS to the receiving manager, acceptance per line with shortages/damages → discrepancy + adjustment, partial receipt; stock counts with frozen snapshot, mobile/barcode counting, blind mode, variance posting; serial register with warranty lookup; product journal with clickable source documents; stock card with running qty/value. |
| **Sales & POS** | Proforma → invoice; serials typed per line; available-qty column; server-side tax engine (VAT Act 2025, Act 1151: VAT 15%, NHIL 2.5%, GETFund 2.5% on the same base, no COVID levy); invoice and line discounts; cashier 3% rule enforced in the database; manager PIN or approval overrides; credit control (block or warn + approval); sell-below-cost permission; touch POS (F2 search, F4 customer, F8 hold, F9 pay, F10 print, Esc cancel), split payments, MoMo prompt, till open/close by denominations, Z-report; offline POS queue (PWA) with conflict review; credit notes with stock return; delivery notes; A4 / 80 mm / 58 mm printing with or without tax breakdown, QR “pay this invoice” link, PDF, share. |
| **Payments** | Receipts with allocation (oldest first or manual), customer credit, advances (Customer Advances liability, apply/refund with approval), reversal by linked document; cheque register (Received → Deposited → Cleared/Bounced/Replaced/Cancelled) where pending cheques never touch AR; Hubtel Online Checkout and Direct MoMo prompt with idempotent callbacks, fees to Hubtel Charges, status re-checks, settlement reconciliation. Mock mode for demos. |
| **Purchasing** | Requisitions (also from below-reorder), POs (Draft → Approved → Sent → Partially received → Received → Closed), GRNs against POs with bins and serials (Dr Inventory / Cr GRNI), landed costs by value or quantity, vendor bills with three-way match warnings and recoverable input taxes, vendor payments with WHT certificates and approval, issued cheques, debit notes. |
| **Finance** | Ghana SME chart of accounts, posting rules, journals (manual with segregation of duties, recurring, auto-reversing), expenses and petty cash vouchers, account transfers, bank reconciliation (CSV/XLSX import, auto-match, manual match, post bank-only items, completion with difference), budgets, fiscal periods (open / soft-closed / locked), opening balances (GL, customers, vendors, stock), trial balance, P&L with comparison, balance sheet, cash flow, GL detail, VAT return and tax registers. |
| **Fleet** | Vehicles (documents, expiry alerts, issues → Off Road when blocking), drivers (licence checks), rate cards, job orders (assign → accept → start → deliver with signature, photos and GPS → verify), waybill links that work without login and expire, signed waybill PDF, driver payouts (verified jobs less deductions → approve → pay), fuel requests and efficiency, maintenance schedules and work orders. |
| **HR & attendance** | Employee records and documents, shifts, GPS + geofence check-in/out with optional selfie, shared kiosk mode with staff ID + PIN, lateness, auto-close, corrections with audit, monthly sheet with lock and payroll export, leave requests and approval, holidays. |
| **SMS & surveys** | Template per event, queue with retries and dead-letter, quiet hours for marketing, opt-out (STOP), direct SMS with segment counter, campaigns with segment builder, preview and schedule, birthday SMS, payment reminders, NPS surveys by SMS link. |
| **Portals** | Customer portal (OTP login): balance, invoices with PDF, pay by MoMo/card, payments, statement, quotes, support tickets, surveys, profile change requests. Online store with branch stock, cart, checkout (pickup/delivery, pay now or on delivery). Driver app. Staff app (check-in, history, leave, documents). |
| **CRM & tickets** | Drag-and-drop pipeline (@dnd-kit), leads, activities and reminders, convert to customer; tickets with SLA timers, internal notes, escalation, customer rating. |
| **Reports & dashboards** | Role-aware dashboard and a library of 53 reports (sales, receivables, payables, inventory, finance, tax, fleet, HR, CRM, executive) — all SQL, all exportable to PDF/XLSX/CSV. |
| **Extras** | Audit trail with before/after values and login history, Ctrl/Cmd+K global search, barcode scanning (USB + camera) and Code 128 label printing, installable PWA, attachments everywhere (private bucket, signed URLs), TOTP 2FA for Super Admin/Director/Accountant, session timeout, forced password change, loyalty points, promotions, data health checks, comments with @mentions, demo toggle and reset, What’s new, per-role quick-start guides, full backup export (CSV + JSON zip). |

## 2. Prerequisites

* **Node.js 20 LTS** (or 22 LTS) and **npm 10**.
* A **Supabase** project (free tier works for a demo; use Pro for production backups and pg_cron reliability).
* **Supabase CLI** 1.200+ (optional but recommended) — `npm i -g supabase` or see supabase.com/docs/guides/cli.
* A **Hubtel** merchant account for live payments and SMS (not needed in mock mode).
* `psql` (for running the SQL test suites; included with PostgreSQL client tools).

## 3. Supabase setup (step by step)

1. **Create the project** in the Supabase dashboard. Note the *Project URL*, *anon key* and *service-role key* (Settings → API).
2. **Enable extensions** (Database → Extensions): `pgcrypto`, `pg_trgm`, **`pg_cron`** and **`pg_net`**. The migrations create what they can, but hosted projects require pg_cron/pg_net to be enabled in the dashboard.
3. **Apply the migrations** (they create schema, triggers, functions, views, RLS, storage buckets and policies, the Realtime publication and the cron schedules):
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push            # applies supabase/migrations/0001…0099 in order
   ```
   Without the CLI, run each file in `supabase/migrations/` in name order in the SQL editor.
4. **Load data**
   * **Demo / evaluation:** run `supabase/seed.sql` (SQL editor, or `psql "$DATABASE_URL" -f supabase/seed.sql`). It loads Adom Trading Company Ltd with three branches, roles, Ghana taxes, chart of accounts, posting rules, payment terms, the four tiers, SMS templates, CRM stages, 10 customers, 5 vendors, 30 products with opening stock, vehicles, drivers, employees and — because the first line sets `inventorypro.seed_demo = on` — demo transactions so dashboards are not empty. Set it to `off` for masters only.
   * **Clean production start:** skip `seed.sql`. `bootstrap_super_admin` (step 4 below) creates the company with all defaults; you then add branches in the onboarding wizard.
5. **Store the cron secrets in Vault** so pg_cron can call the Edge Functions (SQL editor):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<service-role-key>', 'service_role_key');
   ```
   The schedules (`inventorypro-*`, Africa/Accra = UTC) are created by migration 0019: SMS queue every minute, Hubtel status every 5 minutes, cheque-due 07:00, birthdays 08:00, payment reminders 09:00, document expiry 06:30, attendance auto-close 23:59, recurring journals 00:30, CRM reminders and ticket escalation every 15 minutes, scheduled campaigns every 5 minutes. Check them with `select * from cron.job;`.
6. **Deploy the Edge Functions and set their secrets** (never prefix these with `VITE_`):
   ```bash
   supabase functions deploy hubtel-checkout hubtel-receive-money hubtel-callback hubtel-status-check \
     send-sms sms-worker otp-request otp-verify waybill-link scheduled-jobs admin-users
   supabase secrets set HUBTEL_MODE=mock HUBTEL_CALLBACK_TOKEN=$(openssl rand -hex 24) \
     APP_BASE_URL=https://inventory.yourcompany.com.gh HUBTEL_SMS_SENDER_ID=YourBrand
   # live mode later: HUBTEL_CLIENT_ID, HUBTEL_CLIENT_SECRET, HUBTEL_MERCHANT_ACCOUNT, HUBTEL_POS_SALES_ID
   ```
   `supabase/config.toml` disables gateway JWT checks only for functions that authenticate another way (callback token, OTP, waybill token, service role) — each of them verifies its caller itself.
7. **Auth settings** (Authentication → Providers / Settings): keep **Email** enabled, **disable public sign-ups** (staff are created by an admin; portal users by OTP), set *Site URL* to your app URL, enable **TOTP MFA**. Portal users get a synthetic `@portal.invalid` address and never receive email.
8. **App settings:** in the app go to *Settings → Business rules* and set **Public app address** (`app_base_url`) — it is used in SMS links (waybills, invoices, surveys, transfer reviews).
9. **Generate types** after any schema change: `npm run gen:types` (uses `supabase gen types typescript --linked`).

Verify the database at any time with the SQL test suites: `DATABASE_URL=postgres://… npm run test:db` (all suites run in a transaction that is rolled back).

## 4. Creating the first admin user

1. In Supabase → Authentication → Users, **invite** or **add** a user with your email (and a password if adding).
2. In the SQL editor run:
   ```sql
   select bootstrap_super_admin('you@company.com');
   ```
   This links the user to the company as **Super Admin** with access to every branch (and creates the company with defaults if there is none).
3. Sign in at `/login`, enrol two-factor authentication when asked, then finish the **onboarding wizard** (*Settings → Onboarding*): company details and TIN, logo and colours, branches, business rules, users, data import. Demo staff log-ins are not created by the seed — add your team under *Settings → Users*.

## 5. Local run

```bash
cp .env.example .env          # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev                   # http://localhost:5173
npm run build                 # production build into dist/
npm run typecheck
npm run lint
npm test                      # Vitest: tax, money, pricing, discount, credit, aging, payout, SMS, labels
npm run preview               # serve the production build
npm run gen:types             # regenerate src/types/database.ts from the linked project
npm run test:db               # SQL acceptance, smoke and RLS suites (needs psql + DATABASE_URL)
```

For a fully local stack: `supabase start` then `supabase db reset` (applies migrations and `seed.sql`), and point `.env` at the local URL/anon key printed by `supabase start`.

## 6. Deploying

**Vercel** — import the repo, framework *Vite*, build command `npm run build`, output directory `dist`, environment variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_NAME`, `VITE_DEFAULT_TIMEZONE`. Add `vercel.json` (included) so client-side routes fall back to `index.html`.

**Netlify** — build command `npm run build`, publish directory `dist`, same variables. `public/_redirects` (included) contains `/* /index.html 200`.

**Switching Hubtel to live**
1. In Hubtel, create API keys and note the merchant account number and POS Sales ID; register your SMS sender ID.
2. `supabase secrets set HUBTEL_MODE=live HUBTEL_CLIENT_ID=… HUBTEL_CLIENT_SECRET=… HUBTEL_MERCHANT_ACCOUNT=… HUBTEL_POS_SALES_ID=…`
3. Set the callback URL in Hubtel to `https://<project-ref>.supabase.co/functions/v1/hubtel-callback?token=<HUBTEL_CALLBACK_TOKEN>` (the functions also send it with every request), and the SMS delivery-report / inbound URL to `…/functions/v1/sms-worker?token=<HUBTEL_CALLBACK_TOKEN>`.
4. In the app: *Settings → Integrations → Mode = Live*. Live is used only when **both** the server secret and the setting say live, so a misconfiguration falls back to mock rather than charging customers twice.
5. Make a GH₵1 test payment and check *Payments → Hubtel* and the receipt it created.

## 7. Role and permission matrix

Generated from the seeded `role_permissions` (109 permissions; Super Admin holds `admin.all`). Driver, Employee and Customer are portal-only roles whose access is defined by RLS on their own rows. Change any of this under *Settings → Roles & permissions*.

SA Super Admin · DIR Director · BM Branch Manager · ACC Accountant · CSH Cashier · REP Sales Rep · WH Warehouse / Storekeeper · PUR Purchasing Officer · FLT Fleet Manager · HR HR Officer · KSK Attendance kiosk

| Permission | Module | What it allows | SA | DIR | BM | ACC | CSH | REP | WH | PUR | FLT | HR | KSK |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `admin.all` | admin | Everything (Super Admin) | ✓ |  |  |  |  |  |  |  |  |  |  |
| `approvals.view` | admin | View all approval requests | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `audit.view` | admin | View the audit trail and login history | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `backup.export` | admin | Full data backup export | ✓ |  |  |  |  |  |  |  |  |  |  |
| `branches.all` | admin | Access all branches and the consolidated view | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `export.run` | admin | Export lists and reports | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |
| `import.run` | admin | Import master data | ✓ |  |  |  |  |  |  |  |  |  |  |
| `roles.manage` | admin | Edit roles and permissions | ✓ |  |  |  |  |  |  |  |  |  |  |
| `users.manage` | admin | Create and edit users and their branches | ✓ |  |  |  |  |  |  |  |  |  |  |
| `crm.edit` | crm | Edit leads and activities | ✓ |  | ✓ |  |  | ✓ |  |  |  |  |  |
| `crm.view` | crm | View CRM | ✓ | ✓ | ✓ |  |  | ✓ |  |  |  |  |  |
| `customers.credit_edit` | customers | Change credit limits and terms | ✓ |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `customers.edit` | customers | Create and edit customers | ✓ |  | ✓ |  | ✓ | ✓ |  |  |  |  |  |
| `customers.view` | customers | View customers | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |
| `dashboard.view` | dashboard | View the login dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `expenses.approve` | finance | Approve expenses above threshold | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `expenses.edit` | finance | Enter and post expenses | ✓ |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `expenses.view` | finance | View expenses | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |
| `finance.bank_rec` | finance | Bank reconciliation | ✓ |  |  | ✓ |  |  |  |  |  |  |  |
| `finance.edit` | finance | Create journals, accounts and bank accounts | ✓ |  |  | ✓ |  |  |  |  |  |  |  |
| `finance.journal.approve` | finance | Approve manual journals above threshold | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `finance.post` | finance | Post journals and transfers | ✓ |  |  | ✓ |  |  |  |  |  |  |  |
| `finance.post_closed_period` | finance | Post into soft-closed periods | ✓ |  |  |  |  |  |  |  |  |  |  |
| `finance.view` | finance | View the general ledger and finance documents | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |
| `periods.lock` | finance | Create fiscal years, soft-close and lock periods | ✓ |  |  |  |  |  |  |  |  |  |  |
| `fleet.edit` | fleet | Manage vehicles, drivers, rate cards and jobs | ✓ |  | ✓ |  |  |  |  |  | ✓ |  |  |
| `fleet.jobs.verify` | fleet | Verify delivered jobs | ✓ |  | ✓ |  |  |  |  |  | ✓ |  |  |
| `fleet.maintenance` | fleet | Work orders and vehicle issues | ✓ |  | ✓ |  |  |  |  |  | ✓ |  |  |
| `fleet.payout.approve` | fleet | Approve driver payouts | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `fleet.payout.run` | fleet | Run and pay driver payouts | ✓ |  |  |  |  |  |  |  | ✓ |  |  |
| `fleet.rate_override` | fleet | Override driver amounts | ✓ |  |  |  |  |  |  |  | ✓ |  |  |
| `fleet.view` | fleet | View fleet | ✓ | ✓ | ✓ |  |  |  |  |  | ✓ |  |  |
| `hr.attendance.correct` | hr | Correct attendance | ✓ |  |  |  |  |  |  |  |  | ✓ |  |
| `hr.attendance.lock` | hr | Approve and lock monthly attendance | ✓ |  |  |  |  |  |  |  |  | ✓ |  |
| `hr.edit` | hr | Edit employee records | ✓ |  |  |  |  |  |  |  |  | ✓ |  |
| `hr.kiosk` | hr | Run the shared check-in kiosk | ✓ |  |  |  |  |  |  |  |  |  | ✓ |
| `hr.leave.approve` | hr | Approve leave | ✓ | ✓ | ✓ |  |  |  |  |  |  | ✓ |  |
| `hr.view` | hr | View employees and attendance | ✓ | ✓ | ✓ |  |  |  |  |  |  | ✓ |  |
| `inventory.adjust.approve` | inventory | Approve large adjustments | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `inventory.adjust.post` | inventory | Post stock adjustments | ✓ |  | ✓ |  |  |  | ✓ |  |  |  |  |
| `inventory.bin_transfer` | inventory | Post bin-to-bin transfers | ✓ |  | ✓ |  |  |  | ✓ |  |  |  |  |
| `inventory.count` | inventory | Run stock counts | ✓ |  | ✓ |  |  |  | ✓ |  |  |  |  |
| `inventory.edit` | inventory | Create stock documents, bins and warehouses | ✓ |  | ✓ |  |  |  | ✓ |  |  |  |  |
| `inventory.serial.view` | inventory | View the serial register | ✓ | ✓ | ✓ |  |  |  | ✓ |  |  |  |  |
| `inventory.transfer.accept` | inventory | Accept inter-branch transfers | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `inventory.transfer.dispatch` | inventory | Dispatch inter-branch transfers | ✓ |  | ✓ |  |  |  | ✓ |  |  |  |  |
| `inventory.view` | inventory | View stock, ledger and stock documents | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |
| `advances.refund` | payments | Request advance refunds | ✓ |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `advances.refund.approve` | payments | Approve advance refunds | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `cheques.manage` | payments | Deposit, clear, bounce and replace cheques | ✓ |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `cheques.record` | payments | Record cheques received | ✓ |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `hubtel.use` | payments | Send Hubtel MoMo prompts and checkout links | ✓ |  | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |
| `payments.edit` | payments | Create receipts | ✓ |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `payments.post` | payments | Post and allocate receipts | ✓ |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `payments.reverse` | payments | Request receipt reversals | ✓ |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `payments.reverse.approve` | payments | Approve receipt reversals | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `payments.view` | payments | View receipts and payments | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |
| `pos.till.manage` | pos | View and close any till in the branch | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `pos.use` | pos | Use the POS and open a till | ✓ |  | ✓ |  | ✓ |  |  |  |  |  |  |
| `pricing.approve` | pricing | Approve queued price changes | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `pricing.edit` | pricing | Edit price tiers and rules; recalculate prices | ✓ |  |  |  |  |  |  |  |  |  |  |
| `pricing.override` | pricing | Set manual prices | ✓ |  |  |  |  |  |  |  |  |  |  |
| `pricing.view` | pricing | View costs, margins and price history | ✓ | ✓ | ✓ | ✓ |  |  |  | ✓ |  |  |  |
| `products.edit` | products | Create and edit products | ✓ |  |  |  |  |  |  |  |  |  |  |
| `products.view` | products | View products | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |
| `purchasing.approve` | purchasing | Approve requisitions and POs | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `purchasing.bill` | purchasing | Enter vendor bills and debit notes | ✓ |  |  | ✓ |  |  |  | ✓ |  |  |  |
| `purchasing.edit` | purchasing | Create requisitions and POs | ✓ |  |  |  |  |  |  | ✓ |  |  |  |
| `purchasing.grn` | purchasing | Receive goods (GRN) and landed costs | ✓ |  |  |  |  |  | ✓ | ✓ |  |  |  |
| `purchasing.pay` | purchasing | Pay vendors | ✓ |  |  | ✓ |  |  |  |  |  |  |  |
| `purchasing.pay.approve` | purchasing | Approve vendor payments above threshold | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `purchasing.view` | purchasing | View purchasing documents | ✓ | ✓ | ✓ | ✓ |  |  | ✓ | ✓ |  |  |  |
| `reports.director` | reports | Director insights and branch league | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `reports.finance` | reports | Finance and tax reports | ✓ | ✓ |  | ✓ |  |  |  |  |  |  |  |
| `reports.fleet` | reports | Fleet reports | ✓ | ✓ | ✓ |  |  |  |  |  | ✓ |  |  |
| `reports.hr` | reports | HR reports | ✓ | ✓ | ✓ |  |  |  |  |  |  | ✓ |  |
| `reports.inventory` | reports | Inventory reports | ✓ | ✓ | ✓ | ✓ |  |  | ✓ |  |  |  |  |
| `reports.own_sales_only` | reports | Limit sales reports to own sales | ✓ |  |  |  | ✓ | ✓ |  |  |  |  |  |
| `reports.purchasing` | reports | Purchasing reports | ✓ | ✓ |  | ✓ |  |  |  | ✓ |  |  |  |
| `reports.sales` | reports | Sales and profitability reports (all users) | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |
| `reports.view` | reports | Open the report library | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| `sales.credit_override` | sales | Approve credit limit overrides | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `sales.discount.approve` | sales | Approve discounts above limit (manager override / PIN) | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `sales.discount.cashier` | sales | Cashier discount (walk-in / General tier, up to the cashier limit) | ✓ |  | ✓ |  | ✓ |  |  |  |  |  |  |
| `sales.discount.line` | sales | Give line discounts (within the user limit) | ✓ |  | ✓ |  |  | ✓ |  |  |  |  |  |
| `sales.discount.unlimited` | sales | Give any discount | ✓ |  |  |  |  |  |  |  |  |  |  |
| `sales.edit` | sales | Create proformas and invoices | ✓ |  | ✓ |  | ✓ | ✓ |  |  |  |  |  |
| `sales.online_orders` | sales | Manage online orders | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `sales.post` | sales | Post invoices | ✓ |  | ✓ |  | ✓ | ✓ |  |  |  |  |  |
| `sales.price_override` | sales | Change unit prices on documents | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `sales.returns` | sales | Credit notes and returns | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `sales.sell_below_cost` | sales | Sell below cost | ✓ |  |  |  |  |  |  |  |  |  |  |
| `sales.view` | sales | View sales documents | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |
| `sales.void` | sales | Request invoice voids | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `sales.void.approve` | sales | Approve voids | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |  |
| `branding.edit` | settings | Edit company profile, theme and document designer | ✓ |  |  |  |  |  |  |  |  |  |  |
| `settings.edit` | settings | Edit settings, number sequences, posting rules | ✓ |  |  |  |  |  |  |  |  |  |  |
| `settings.view` | settings | View settings | ✓ | ✓ |  |  |  |  |  |  |  |  |  |
| `sms.campaigns` | sms | Bulk campaigns and surveys | ✓ |  |  |  |  |  |  |  |  |  |  |
| `sms.send` | sms | Send direct SMS | ✓ |  | ✓ |  |  | ✓ |  |  | ✓ | ✓ |  |
| `sms.templates` | sms | Edit SMS templates | ✓ |  |  |  |  |  |  |  |  |  |  |
| `sms.view` | sms | View SMS log and usage | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |
| `taxes.edit` | taxes | Edit tax rates and groups | ✓ |  |  | ✓ |  |  |  |  |  |  |  |
| `taxes.view` | taxes | View tax set-up and reports | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |  |  |
| `tickets.edit` | tickets | Create tickets for customers | ✓ |  | ✓ |  |  | ✓ |  |  |  |  |  |
| `tickets.respond` | tickets | Respond to and resolve tickets | ✓ |  | ✓ |  |  |  |  |  |  |  |  |
| `tickets.view` | tickets | View tickets | ✓ | ✓ | ✓ |  |  | ✓ |  |  |  |  |  |
| `vendors.edit` | vendors | Create and edit vendors | ✓ |  |  |  |  |  |  | ✓ |  |  |  |
| `vendors.view` | vendors | View vendors | ✓ | ✓ | ✓ | ✓ |  |  |  | ✓ |  |  |  |


## 8. Feature overview and screenshots

Screenshots are not bundled; capture them from the demo data and drop them into `docs/screenshots/` with these names.

### Dashboard
_Screenshot to add: `docs/screenshots/dashboard.png`_
### POS
_Screenshot to add: `docs/screenshots/pos.png`_
### Sales invoice
_Screenshot to add: `docs/screenshots/invoice.png`_
### Customer card
_Screenshot to add: `docs/screenshots/customer-card.png`_
### Cheque register
_Screenshot to add: `docs/screenshots/cheques.png`_
### Price List Manager
_Screenshot to add: `docs/screenshots/price-lists.png`_
### Inter-branch transfer acceptance
_Screenshot to add: `docs/screenshots/transfer.png`_
### Stock count (mobile)
_Screenshot to add: `docs/screenshots/stock-count.png`_
### Purchase order → GRN → bill
_Screenshot to add: `docs/screenshots/purchasing.png`_
### Bank reconciliation
_Screenshot to add: `docs/screenshots/bank-rec.png`_
### Fleet dashboard and job order
_Screenshot to add: `docs/screenshots/fleet.png`_
### Driver app – proof of delivery
_Screenshot to add: `docs/screenshots/driver-pod.png`_
### Staff check-in
_Screenshot to add: `docs/screenshots/staff-checkin.png`_
### CRM pipeline
_Screenshot to add: `docs/screenshots/crm.png`_
### Customer portal
_Screenshot to add: `docs/screenshots/portal.png`_
### Online store
_Screenshot to add: `docs/screenshots/shop.png`_
### Reports library
_Screenshot to add: `docs/screenshots/reports.png`_
### Settings – branding
_Screenshot to add: `docs/screenshots/branding.png`_

## 9. Troubleshooting, backup and upgrades

**“Permission denied” / empty lists (RLS).** The user needs (a) an active profile, (b) the branch in *Settings → Users*, and (c) the permission in their role. Super Admin/Director see all branches via `branches.all`. In SQL, `select has_permission('sales.view'), user_branch_ids();` run as the user (Supabase SQL editor → *Run as*) shows what the database sees. A Kumasi user **cannot** read Accra rows by design (see `supabase/tests/rls_test.sql`).

**Cron jobs not firing.** Check `select * from cron.job;` and `select * from cron.job_run_details order by start_time desc limit 20;`. If SMS/Hubtel jobs log `project_url / service_role_key missing from Vault`, repeat step 3.5. pg_net must be enabled. You can also run any job from an external scheduler with `POST /functions/v1/scheduled-jobs {"job":"all"}` and the service-role key.

**SMS not sending.** *SMS → Queue* shows status, attempts and the last error; after 5 failures a message is marked *dead*. In mock mode messages are logged as sent and printed in the `send-sms` function logs. Live needs `HUBTEL_MODE=live`, SMS keys, a registered sender ID and *Settings → Integrations → Live*. Marketing messages wait for quiet hours to end; opted-out numbers are skipped.

**Hubtel callback not reaching.** The callback URL must include `?token=<HUBTEL_CALLBACK_TOKEN>`; wrong tokens get 403 (see the function logs). The 5-minute status job settles payments whose callback was missed, and expires prompts after 30 minutes. A repeated callback never posts twice (unique client reference).

**OTP codes.** Codes last 5 minutes (`otp_ttl_seconds`), lock after 5 wrong attempts, one per minute per phone, 5 per hour per phone, 20 per hour per IP. For local testing only, `select set_setting('otp_debug_echo', 'true');` returns the code in the API response — never enable it in production.

**Posting refused.** Messages come from the database and say why (period locked, stock not available, credit limit, discount above limit, approval required). *Approvals* shows what is waiting; *Data health* runs the control-account reconciliations.

**Backups.** Supabase Pro takes daily backups (and PITR as an add-on). In the app, *Import & export → Full backup* downloads every table as CSV and JSON in one zip for data portability. See [docs/BACKUP.md](docs/BACKUP.md) for `pg_dump` commands and restore.

**Upgrading.** Add new migrations with a higher number (never edit applied ones), run `supabase db push`, redeploy functions, `npm run gen:types`, then `npm run typecheck && npm test && npm run build` and `npm run test:db` against a staging copy before production. `0099_privileges.sql` re-runs safely and must stay last.

---

### Verification status of this package

The database layer was applied to PostgreSQL 16 and exercised by the SQL suites in `supabase/tests` (acceptance tests 1–18 except the print test, 115 smoke checks, 29 RLS checks — all passing), and the calculators by the Vitest suite. The package was produced in an environment **without network access**, so `npm install`, `vite build`, ESLint and a type-check against the real React/Supabase type definitions could not be run there; the application code was checked with the TypeScript compiler against stand-in declarations for third-party libraries, bundled with esbuild to confirm every import resolves, and scanned for unknown table/column/RPC names against the live schema. Run `npm install && npm run typecheck && npm run lint && npm test && npm run build` once on your machine and fix anything they report before going live.
