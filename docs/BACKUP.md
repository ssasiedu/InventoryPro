# Backup and restore

## What to back up
* **Database** (all business data): the source of truth.
* **Storage buckets**: product-images, branding, attachments, signatures, employee-docs, cheque-scans.
* **Secrets**: keep a copy of Edge Function secrets and Vault entries in your password manager (not in git).

## Automatic backups
Supabase Pro projects take daily database backups; add Point-in-Time Recovery for production. Check *Database → Backups* in the dashboard.

## Manual database dump
```bash
# from Settings → Database → Connection string (use the direct connection, not the pooler)
pg_dump "$DATABASE_URL" --schema=public --schema=storage --no-owner --no-privileges -Fc -f inventorypro-$(date +%F).dump
```
Restore into a fresh project:
```bash
supabase link --project-ref <new-ref> && supabase db push          # schema, functions, policies
# load the data with triggers switched off, so ledger → balance triggers and
# immutability guards do not fire a second time on rows that already contain the result
PGOPTIONS='-c session_replication_role=replica' \
  pg_restore --data-only --no-owner --no-privileges -d "$NEW_DATABASE_URL" inventorypro-YYYY-MM-DD.dump
```
Then sign in and open *Data health*: every check must be green (stock ledger = balances, journals balanced, AR/AP sub-ledgers = control accounts).

## In-app export (data portability)
*Import & export → Full backup* downloads a zip with one **CSV** (Excel-friendly, UTF-8 with BOM) and one **JSON** file per table that the signed-in administrator can see, plus `manifest.json`. It is meant for handing data to the client or another system; use `pg_dump` for disaster recovery.

## Storage
```bash
supabase storage cp -r ss:///attachments ./backup/attachments --experimental
```
(or download from the dashboard). Paths are `<org>/<branch|org>/<entity>/<file>`, so files restore to the same paths.

## Upgrades
1. Take a dump. 2. Apply new migrations on a staging copy (`supabase db push`), run `npm run test:db` against it. 3. Deploy functions, then the web app. 4. Run *Data health*.
