-- Revert of 0338. Run only with the owner's approval; existing rows are unaffected.
begin;
drop trigger if exists zz_receiver_signature on public.booking_stage_transitions;
drop trigger if exists trg_signature_image_protect on public.evidence_files;
drop trigger if exists trg_signature_audit on public.signatures;
drop trigger if exists trg_signature_artifact on public.signatures;
drop function if exists public.require_receiver_signature();
drop function if exists public.protect_signature_image();
drop function if exists public.audit_signature_captured();
drop function if exists public.enforce_signature_artifact();
commit;
