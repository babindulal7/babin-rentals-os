# DATABASE-DISASTER-RECOVERY-SOP

1. **Verify Integrity:** Check SHA-256 of the `.enc` file against `SHA256SUMS.txt` / `BACKUP-SHA256SUMS.txt`.
2. **Decrypt:** Unprotect `backup_key_<ts>.dpapi` using Windows DPAPI (`CurrentUser`) and decrypt `.dump.enc` with AES-256-CBC.
3. **Prepare Target:** Create a clean PostgreSQL 17 / Supabase database. If restoring to vanilla PG17, pre-create `anon`, `authenticated`, `service_role`, `authenticator` roles.
4. **Restore:** Run `pg_restore -w -h <host> -p 5432 -U postgres -d <target_db> --no-owner --no-privileges <dump_file>`.
5. **Reconcile:** Verify table counts, `auth.users`, `storage.buckets`, `storage.objects`, and `pg_policies`.
