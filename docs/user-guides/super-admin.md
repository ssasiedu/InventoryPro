# Super Admin – quick start

**First day**
1. Sign in at `/login`, set up two-factor authentication (Google Authenticator, Microsoft Authenticator or Authy) when asked.
2. Open the **setup wizard** from the dashboard banner (*Settings → Onboarding*): company details and TIN → logo and colours (the preview warns if text would be hard to read) → branches (each gets a main warehouse, Receiving / Main Store / Sales Floor / Damaged bins, an In-Transit location, a walk-in customer and cash/MoMo accounts) → business rules → users → data.
3. **Users** (*Settings → Users → Add user*): name, email, roles, branches, which branches they manage. Give the temporary password to the person; they must change it at first sign-in.
4. **Data**: *Import & export* → choose Products / Customers / Vendors … → download the template → fill it → upload → **Dry run** (red rows show what to fix) → **Import**. If any row fails, nothing is saved.
5. **Opening balances**: *Finance → Opening balances* (GL, customers, vendors) and an *Opening stock* adjustment per branch.

**Settings you own**
* *Business rules*: cashier discount limit (3%), credit control, cheque clearing days, negative stock, OTP, SMS quiet hours, public app address (needed for SMS links).
* *Approval rules*: thresholds for adjustments, journals, expenses, vendor payments, refunds, voids.
* *Roles & permissions*: tick permissions per role; sensitive ones are marked.
* *Integrations*: Hubtel mode (Mock / Live), sender ID; *Send test SMS*.
* *Finance → Fiscal periods*: soft-close and lock months.
* *Demo data*: switch demo mode off before going live.

**Keep an eye on**: *Data health* (must be all green), *Audit log*, *Approvals*. Take a **Full backup** (*Import & export → Full backup*) monthly.
