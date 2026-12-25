# AGENT-06 — Independent Mac Restoration Runbook (macOS)

- **Date:** December 25, 2026
- **Status:** **READY FOR EXECUTION WHEN MAC IS REACHABLE** (Blocked from Windows host — no SSH/Tailscale route)
- **Zero Production Writes:** All steps restore into an isolated local PostgreSQL 17 database on macOS.

---

## 1. Prerequisites on macOS
1. Install Homebrew PostgreSQL 17 and Node.js 22/24:
   ```zsh
   brew install postgresql@17 node
   brew services start postgresql@17
   export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"
   ```
2. Clone repository at the certified commit (`725373daafcc526f6c6b288bcbd72495a28b12c2` or newer Owner-approved RC):
   ```zsh
   git clone https://github.com/babindulal7/babin-rentals-os.git
   cd babin-rentals-os
   npm ci
   ```
3. Obtain the **off-Windows escrowed recovery key** (never via Git/chat) and place it at `~/BabinBackupKeys/recovery.key` with `chmod 600 ~/BabinBackupKeys/recovery.key`.
4. Download the latest encrypted backup set from Google Drive folder `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1` into `~/babin-mac-drill/encrypted/` (e.g. `production_backup_<ts>.dump.enc`, `production_roles_<ts>.sql.enc`, `backup_key_<ts>.aead.json`, `SHA256SUMS.txt`, `manifest.json`, and `storage-aead/` artifacts).

---

## 2. Verify Remote Checksums Before Decryption
```zsh
cd ~/babin-mac-drill/encrypted
shasum -a 256 -c SHA256SUMS.txt
```
Confirm all encrypted artifacts report `OK`.

---

## 3. Decrypt Without Windows DPAPI (`BABIN-AEAD-V1`)
```zsh
mkdir -p ~/babin-mac-drill/plain && chmod 700 ~/babin-mac-drill/plain
node scripts/backup-crypto.mjs --decrypt \
  ~/babin-mac-drill/encrypted \
  ~/babin-mac-drill/plain \
  --key ~/BabinBackupKeys/recovery.key
```
For storage binaries (`evidence` bucket):
```zsh
mkdir -p ~/babin-mac-drill/storage-plain && chmod 700 ~/babin-mac-drill/storage-plain
node scripts/backup-storage-aead.mjs --restore \
  ~/babin-mac-drill/storage-encrypted \
  ~/babin-mac-drill/storage-plain \
  --key ~/BabinBackupKeys/recovery.key
shasum -a 256 ~/babin-mac-drill/storage-plain/evidence/**/*
```

---

## 4. Isolated PostgreSQL 17 Restore & Parity Verification
```zsh
createdb babin_mac_restore_drill
psql -d babin_mac_restore_drill -f ~/babin-mac-drill/plain/production_roles_*.sql
pg_restore --no-password -d babin_mac_restore_drill ~/babin-mac-drill/plain/production_backup_*.dump
```
Verify parity (expect `187` public tables, `328` functions, `5` `auth.users`, `7` `storage.objects`, RLS policies & grants intact):
```zsh
psql -d babin_mac_restore_drill -c "\
  select (select count(*) from information_schema.tables where table_schema='public') as public_tables, \
         (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public') as public_funcs, \
         (select count(*) from auth.users) as auth_users, \
         (select count(*) from storage.objects) as storage_objects;"
```

---

## 5. Plaintext Cleanup After Recording Evidence
```zsh
dropdb babin_mac_restore_drill
rm -rf ~/babin-mac-drill/plain ~/babin-mac-drill/storage-plain
```
Record total elapsed restore duration and parity counts in `docs/db-readiness/AGENT-04-MAC-RESTORE.md`.
