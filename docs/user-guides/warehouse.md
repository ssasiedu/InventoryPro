# Warehouse Manager / Storekeeper – quick start

* **Stock on hand**: *Inventory → Stock on hand* (by bin; available = on hand − reserved).
* **Goods receipt (GRN)**: *Purchasing → GRNs → New* → choose the PO → **Fill from PO** → adjust quantities to what arrived, choose the bin per line, type serials → **Post**. Stock and average cost update. Print **GRN labels** for the shelves.
* **Adjustments**: *Inventory → Stock documents → New* → type *Stock adjustment*, reason (damaged, expired, found, theft, sample, correction, opening stock) → lines with + or −, bin, quantity, cost for additions → **Validate** → **Post**. Large values go for approval first.
* **Bin-to-bin**: same screen, type *Bin-to-bin transfer*, from bin → to bin.
* **Transfers to another branch**: *Inventory → Transfers → New* → destination branch, lines and source bins → **Validate** (stock is reserved) → **Dispatch** (optionally create a delivery job with driver and vehicle). Stock moves to In-Transit; the receiving manager is SMSed.
* **Stock count**: *Inventory → Stock counts → Start count* → on a phone, scan or search each item and type the counted quantity per bin (system quantities are hidden in blind mode) → add items found → **Post count** (variances become an adjustment).
* **Product journal**: every movement with a link to its document; pick a product for its stock card.
