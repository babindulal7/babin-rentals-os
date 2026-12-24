-- =============================================================================
-- 0164 rollback: RETIRED (RC22). Do not use.
-- This file used to restore function bodies captured on 2026-10-15 over later migrations. It replaced
-- create_booking, create_invoice and enforce_booking_discount_stacking with pre-2026-10-15 bodies, dropped
-- the VAT write guard, and re-granted booking_estimate_total to authenticated. Running it would undo
-- 0315, 0316 and later security work. The statement below makes any accidental run fail at once.
-- Recovery for a bad function body is a forward corrective migration (CREATE OR REPLACE in a new
-- numbered migration). The original text is kept in git history.
-- =============================================================================

do $$
begin
  raise exception '0164 rollback is retired (RC22). It restores 2026-10-15 function bodies over later migrations. Use a forward corrective migration instead.';
end $$;
