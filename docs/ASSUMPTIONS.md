# Assumptions and decisions

Where the brief left a choice open, the option that best protects financial accuracy and auditability was taken. Each decision is listed here so it can be reviewed before go-live. Items marked **CONFIRM** need a business or legal check.

## Taxes and money

| # | Decision |
|---|---|
| A-01 | **CONFIRM.** Tax defaults follow the brief's reading of the VAT Act 2025 (Act 1151) from 1 January 2026: VAT 15%, NHIL 2.5% and GETFund 2.5%, all on the same taxable amount (no cascading), no COVID-19 levy, NHIL and GETFund recoverable as input tax. Rates are effective-dated rows in `tax_rates`; a change is a new row with a start date, so past documents keep their rates. Have your tax adviser confirm the rates and the recoverability of NHIL/GETFund before go-live. |
| A-02 | Tax is rounded once per invoice per tax code (setting `tax_rounding = invoice`), half away from zero to 2 decimals. Line-level rounding is available (`line`). Invoice discounts are spread over lines pro rata to their net amount before tax is calculated. |
| A-03 | Invoices, receipts and journals are numbered **when posted**, so the posted series has no gaps. Drafts show "Draft" until then. Proformas, POs, transfers and job orders are numbered when saved because they go to outside parties first. Numbers can be moved forward in Settings but never backwards. |
| A-04 | Money is `numeric(18,2)`, quantities `numeric(18,3)`, rates `numeric(9,4)`. Weighted-average **unit cost** is kept at `numeric(18,4)` so repeated small receipts do not drift; every posted value is still rounded to 2 decimals. The browser uses integer pesewas (`bigint`) for all arithmetic it displays. |
| A-05 | Tax-inclusive tiers: the tier price is the gross price and the taxable amount is back-calculated (e.g. 120.00 → 100.00 + 2.50 + 2.50 + 15.00). An exempt customer buying on a tax-inclusive tier pays the **ex-tax** amount (the back-calculated taxable value), not the gross price. |
| A-06 | Zero-rated products carry no tax but count as taxable supplies in the VAT return; exempt products and exempt customers are reported separately as exempt supplies. Exemption needs a certificate number, which prints on the invoice; expiring and expired certificates are listed under *Finance → Taxes*. |
| A-07 | Withholding tax on vendor payments defaults to 3% (`wht_rate_default`) and can be set per vendor. The gross bill is settled; the WHT portion is credited to WHT Payable and a certificate number is issued. **Customer-deducted WHT is not automated**: the chart includes 1220 WHT Receivable; create a bank/cash account record “WHT certificates (clearing)” linked to 1220 and receipt the withheld portion into it (reference = certificate number). That posts Dr 1220 / Cr AR and settles the invoice through the normal allocation. |
| A-08 | GRA E-VAT / VSDC integration is not live in this release. Invoices carry TIN, the tax breakdown and a QR code, and `src/lib/tax/adapter.ts` defines the adapter interface for a certified integration later. |

## Sales, credit and discounts

| # | Decision |
|---|---|
| A-09 | The cashier 3% rule (`cashier_discount_pct`) applies to walk-in and General-tier customers only; for other tiers cashiers cannot discount at all. The limit is checked in `validate_discount()` inside the posting transaction, so direct API calls are refused too. A manager PIN (bcrypt-hashed, set in *Settings → My security*) or an approval request can authorise more; both are logged in `discount_overrides`. |
| A-10 | Credit control counts posted invoices less posted receipts and credit notes; **pending cheques do not reduce exposure** until they clear. Mode `block` stops the invoice; mode `warn` creates an approval request and the invoice stays unposted until it is approved. |
| A-11 | Selling below average cost needs `sales.sell_below_cost`; without it the line is refused at posting. |
| A-12 | Duplicate serial numbers warn by default (`serial_duplicate_mode = warn`) because many suppliers reuse serial formats; switch to `block` to refuse them. Serials are typed by hand on each line as the brief asks. |
| A-13 | Voiding a posted invoice is a reversal: a linked credit note posts the opposite stock and GL entries. Voids need `sales.void` and, above zero value, an approval. |
| A-14 | The POS works offline for cash/card only. Offline sales get a temporary number `OFF-<device>-<n>` and post through the same `pos_pay_and_post` function on reconnect; prices, stock and discounts are re-validated then, and anything refused is shown to the cashier as a conflict to resolve. MoMo (Hubtel) needs a connection. |
| A-15 | Loyalty points (optional) are **earned** on posted invoices at `loyalty_points_per_ghs` (default 0 = off) and shown in the portal. Redemption is done as an invoice discount within the normal discount rules; automatic point redemption is not included. |

## Inventory

| # | Decision |
|---|---|
| A-16 | Average cost is company-wide (one cost per product across branches), as accounting requires a single inventory valuation. Transfers move value at that cost. |
| A-17 | On transfer acceptance, damaged quantities go to the receiving branch's **Damaged** bin (still owned, not sellable); shortages are written off from In-Transit with a discrepancy record and an adjustment posted to Inventory Adjustments. Quantities not yet accepted stay In-Transit (partial receipt). |
| A-18 | Negative stock is blocked by default per branch (`branches.allow_negative_stock`). Counts use a frozen snapshot of system quantities; movements after the freeze are not double counted because variances are computed against the snapshot. Blind counting is on by default. |
| A-19 | Bin-to-bin transfers post immediately when a permitted user posts them (no value change, so no approval); the value-based approval rule applies to stock adjustments. |

## Payments and cheques

| # | Decision |
|---|---|
| A-20 | Cheques never touch AR or the statement until cleared. A bounced cheque therefore needs no AR reversal; bank charges can be re-billed to the customer as a charge invoice. After `block_cheques_after_bounces` (default 2) bounces the customer is flagged and new cheques are refused. |
| A-21 | Hubtel fees are expensed to *Hubtel Charges* and the receipt is posted at the gross amount, so AR is settled in full and the bank reconciliation matches the net settlement. Pending Hubtel prompts are expired after 30 minutes by the status job. |
| A-22 | Hubtel endpoints (`rmp.hubtel.com` Direct Receive Money, `payproxyapi.hubtel.com` Online Checkout, `api-txnstatus.hubtel.com` status, `sms.hubtel.com` SMS) follow Hubtel's published API; all URLs are overridable by secrets (`HUBTEL_RECEIVE_URL`, `HUBTEL_CHECKOUT_URL`, `HUBTEL_STATUS_URL`, `HUBTEL_SMS_URL`) in case Hubtel changes them. **CONFIRM** against your Hubtel account manager's current documentation and test with GH₵1. |

## Security and access

| # | Decision |
|---|---|
| A-23 | Portal login uses our own OTP Edge Functions (not Supabase phone auth) to get exact rate limits, lockout and one login per phone and portal (customer, driver, staff). One phone linked to several customer accounts signs in to the first; separate logins per contact are available by adding contacts with their own phones. |
| A-24 | Super Admin and Director see all branches (`branches.all`). Everyone else sees only assigned branches. Customers, vendors, products and the chart of accounts are company-wide masters; customer balances are branch-filtered where the branch is selected and consolidated otherwise. |
| A-25 | TOTP 2FA is required for Super Admin, Director and Accountant (`mfa_required_roles`) and enforced by the staff route guard. Adding a database-side `aal2` check to the most sensitive functions (period locks, role changes) is recommended once all such users have enrolled. |
| A-26 | Self-approval is not allowed: the person who requested an approval cannot decide it. Journals are posted by someone other than their creator when `journal_segregation` is on (default). |
| A-27 | Staff accounts are created by an administrator (public sign-up disabled). New staff get a temporary password and must change it at first sign-in. |
| A-28 | The audit log is append-only (UPDATE/DELETE blocked by trigger). Ledger tables (stock ledger, journal lines of posted journals, cheque events, SMS log) are immutable; corrections are always new, linked documents. |

## Fleet, HR, CRM, SMS

| # | Decision |
|---|---|
| A-29 | A driver's job rate is fixed when the driver accepts the job; rate-card changes afterwards do not change it. Overrides need `fleet.rate_override` and a reason. Only **verified** jobs are paid; advances and penalties are deducted in the payout. |
| A-30 | A vehicle issue with severity *Blocking* sets the vehicle *Off Road* and it cannot be assigned until the work order is completed. Expired insurance, roadworthy or driver licence also blocks assignment. |
| A-31 | Attendance geofence defaults to 150 m around the branch GPS point. Check-ins outside it are **accepted but flagged** for the manager (so a GPS glitch does not stop someone working); the kiosk uses the tablet's location. Open check-ins are auto-closed at 23:59 and flagged *missed check-out*. |
| A-32 | **CONFIRM.** The seeded Ghana public holidays are a starting list; movable holidays (Eid al-Fitr, Eid al-Adha, Good Friday/Easter Monday) must be checked against each year's official gazette under *HR → Holidays*. |
| A-33 | Marketing SMS respect opt-outs (reply STOP) and quiet hours (20:00–08:00 by default); transactional SMS (receipts, OTP, cheque status, waybills) are always sent. SMS cost estimates use `sms_cost_per_segment`; actual cost comes from the provider response when available. |
| A-34 | Ticket SLA clocks run 24/7 (no business-hours calendar). Breaches notify Director-level users (`reports.director`) in the app. |

## Platform

| # | Decision |
|---|---|
| A-35 | One deployment serves one company now; every business table already carries `org_id` and RLS enforces it, so adding tenants later needs an org-creation flow but no schema change. Public store/portal functions serve the first organisation. |
| A-36 | `OTP_TTL_SECONDS` in the environment is informational; the database setting `otp_ttl_seconds` (default 300) is what is enforced, so it can be changed without redeploying. Likewise `app_base_url` in Settings takes precedence over the `APP_BASE_URL` secret. |
| A-37 | Supabase Storage keeps original images; images are resized to 1400 px and 320 px thumbnails in the browser on upload. Private files are opened through signed URLs that expire after 5 minutes. |
| A-38 | The UI is English; every string passes through `t()` keys in `src/lib/i18n` so Twi/French packs can be added. Some newer screens still contain inline English text that should be moved into the key file when a second language is added. |
| A-39 | Reports are computed live in SQL; for very large data sets, the heavy ones (stock movement, ABC, RFM) can later be moved to materialised views refreshed nightly without changing the screens. |
| A-40 | **Build verification.** This package was produced without network access, so `npm install`, `vite build`, ESLint and a type-check against the real third-party type definitions could not be run during production. The SQL layer was verified on PostgreSQL 16 with the bundled test suites, and the TypeScript was checked against stand-in library declarations and bundled with esbuild. Run the full `npm` checks once after installing (README §5). |
