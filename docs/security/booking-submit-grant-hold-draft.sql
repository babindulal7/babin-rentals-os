-- REVIEW ONLY: temporary launch hold, not a canonical migration.
-- Do not apply on hosted DB or merge separately. This intentionally disables
-- direct submission, including authenticated portal callers, until the verified
-- server path exists. No service grant is added by this hold.
begin;
revoke execute on function public.submit_booking_request(jsonb)
  from public, anon, authenticated;
commit;

-- Verify against the final canonical chain, including overloads, other RPCs,
-- table/storage grants and inherited roles. Do not regrant authenticated EXECUTE
-- to make UI tests green. The current function derives requester identity from
-- auth.uid(); service-role invocation alone would lose that identity.
-- Before enabling a service-only route, implement trusted verified-JWT actor
-- binding and guest identity handling with no browser-controlled actor input;
-- preserve away mode, ID checks, pricing, open-request ceiling and idempotency.
