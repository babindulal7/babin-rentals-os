# Rulings — 8 December 2026

**Scope:** Product decision O-31 (what a printed label's QR code opens), answered by Babin on 8 December 2026 from the options recorded in `docs/OPEN_DECISIONS.md`.

---

## O-31 — The label QR holds the bare SKU

- **Owner's ruling:** Option A. Every printed item label's QR code holds the bare SKU, the same value as the label's barcode. Stored item URLs are no longer printed.
- **Reading:** The staff scanner looks codes up; it does not follow links. A QR holding the SKU reads in the app the same way the barcode does. No public or staff landing page is part of this ruling. Options B and C stay open for a separate ruling.
- **Changes:** Sticker repo `babin-sticker-studio`, commit `3548347` on `sticker-redesign`, pushed to PR #3. `labelQrValue()` in `src/config/tokens.js` sets the QR value, and `StickerRender.jsx` uses it. Removed: the "QR URL pattern" setting, the per-item "QR Code Target URL" field, and the Website-based QR default. The Website setting stays for the label footer. Import keeps a file's "QR URL" column as data and no longer fills one in.
- **Check before the first production print:** on one real unit, the label SKU must equal its `asset_tag` or `barcode` in the OS. Otherwise the in-app lookup returns unknown code.
- **Revert:** revert commit `3548347` on `sticker-redesign`. That restores the URL setting, the per-item field and the URL fallback in `StickerRender.jsx`.
