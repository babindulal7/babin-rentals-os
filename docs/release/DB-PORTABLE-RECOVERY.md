# DB — Portable Disaster Recovery Design & Audit (`FIX-05`)

- **Date:** 2026-12-25
- **Current Mechanism:** AES-256-CBC with per-backup random 256-bit key protected by Windows DPAPI (`CurrentUser` scope, `backup_key_<ts>.dpapi`).
- **Existing Backups Preserved:** Yes (0 existing backups modified or deleted; no encryption system replaced without owner approval).

## 1. Risk Assessment of Current Mechanism

1. **Machine/User Lock-In (CRITICAL):** Windows DPAPI `CurrentUser` keys are bound to the Windows user SID and machine master key. If the Windows OS drive fails or the user profile is lost, `*.dump.enc` files on Google Drive (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`) **cannot be decrypted** on another machine.
2. **Unauthenticated Encryption (HIGH):** AES-256-CBC without HMAC/AEAD does not detect ciphertext tampering prior to decryption.

## 2. Recommended Portable Recovery Design (Owner Approval Required)

- **Cipher:** **AES-256-GCM** (authenticated encryption with 96-bit random nonce and 128-bit authentication tag) or **`age`** (`age -r <public-key>`, X25519 + ChaCha20-Poly1305).
- **Key Management:**
  - Generate an owner-controlled asymmetric keypair (`age-keygen`) or high-entropy passphrase-derived KEK (`Argon2id` / `PBKDF2-SHA256` >= 600,000 iterations).
  - Store the **public key** on the backup host for unattended encryption (zero secret exposure during backup runs).
  - Store the **private recovery key** offline in two independent owner-controlled locations (e.g., hardware password manager + sealed paper recovery sheet in physical safe). **Never** commit to GitHub or upload to Google Drive alongside backups.
- **Migration Path:** Keep existing DPAPI-encrypted backups intact; once owner approves, dual-encrypt new backups or cut over to `age`/AES-256-GCM and run an independent cross-machine Google Drive download + checksum + decrypt + `pg_restore` drill, recording full RTO duration.

## 3. Current Drill Status

- **Local restore duration (unencrypted verified dump):** `11.99s` (`babin_rehearsal_rc24_20261225`).
- **Independent cross-machine Google Drive decrypt drill:** **PENDING OWNER APPROVAL** of portable key mechanism (cannot decrypt current DPAPI-bound `.enc` files on a separate machine/user profile by design).
