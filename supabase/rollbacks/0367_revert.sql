-- Undo 0367. No data changes.
begin;
drop trigger if exists zz_bill_written_directly on public.invoices;
drop trigger if exists zz_bill_line_written_directly on public.invoice_lines;
drop trigger if exists zz_damage_cost_lowered on public.damage_findings;
drop trigger if exists zz_case_held_amount on public.cases;
drop function if exists public.guard_bill_written_directly();
drop function if exists public.guard_damage_cost_lowered();
drop function if exists public.guard_case_held_amount();
commit;
