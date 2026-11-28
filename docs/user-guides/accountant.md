# Accountant – quick start

**Receipts and cheques**
* *Payments → Receive payment*: choose customer, method, amount → allocate to invoices (oldest first or by hand) → **Post**. Money not allocated stays as customer credit.
* *Cheques → Record cheque*: number, drawer, bank, date (post-dated allowed), amount, the invoices it pays, a photo. A cheque **does not** reduce the invoice or appear on the statement until you **Mark cleared** with the bank date and reference. **Mark bounced** changes nothing in AR; you can re-bill bank charges.
* *Advances*: apply to invoices or refund (refunds need approval).

**Daily / weekly**
* *Payments → Hubtel*: settlement reconciliation (gross, fees, expected settlement per day).
* *Finance → Bank reconciliation*: import the bank CSV/Excel → **Auto-match** → match the rest or **Post** bank charges/interest → **Complete reconciliation** (difference should be 0).
* *Finance → Expenses / Petty cash*: record with a receipt photo; large expenses go for approval.

**Month end**
1. Post accruals (journals with an auto-reverse date) and recurring journals (*Run due now*).
2. Check *Data health* (all green) and the Trial balance.
3. Run *Tax → VAT return summary* (output tax, input tax, net payable per tax and branch) and the output/input registers for GRA filing.
4. Soft-close the month in *Finance → Fiscal periods*; lock it after review.

Journals you create must be posted by someone else when segregation of duties is on.
