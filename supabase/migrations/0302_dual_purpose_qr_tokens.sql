-- PROPOSED ADDITIVE MIGRATION (DO NOT APPLY TO LIVE OR STAGING WITHOUT OWNER APPROVAL)
-- Dual-Purpose QR Identity Mapping & Allowlisted Public Resolver (QR-01, QR-05, QR-07, QR-08)
--
-- Design guarantees:
-- 1. Permanent, opaque, high-entropy public tokens mapped to immutable entity IDs.
-- 2. Retired tokens remain permanently reserved and can never be reassigned to another asset.
-- 3. Public resolver RPC (`resolve_public_qr_token`) exposes ONLY allowlisted public columns
--    (status, entity_type, sku, equipment_name, brand, category, public_image_url).
-- 4. Internal IDs, serial numbers, storage locations, costs, margins, bookings, client records,
--    invoices, and staff data are NEVER returned by the public resolver.
-- 5. Internal-only entities (rack, shelf, location) return `status = 'internal_only'` publicly.
-- 6. Rollback: DROP FUNCTION public.resolve_public_qr_token(text); DROP TABLE public.qr_tokens;

BEGIN;

CREATE TABLE IF NOT EXISTS public.qr_tokens (
  token text PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9]{8,24}$'),
  entity_type text NOT NULL CHECK (
    entity_type IN ('equipment_unit', 'equipment_product', 'rack', 'shelf', 'case', 'location')
  ),
  entity_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  retired_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One active token per entity; retired tokens remain permanently reserved in `qr_tokens`.
CREATE UNIQUE INDEX IF NOT EXISTS qr_tokens_one_active_per_entity_idx
  ON public.qr_tokens (entity_type, entity_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS qr_tokens_entity_lookup_idx
  ON public.qr_tokens (entity_type, entity_id);

ALTER TABLE public.qr_tokens ENABLE ROW LEVEL SECURITY;

-- Strict RLS: anonymous users have NO direct table access; staff may read active/retired mappings.
-- Client accounts are also "authenticated", so the policy names staff.
DROP POLICY IF EXISTS qr_tokens_staff_read ON public.qr_tokens;
CREATE POLICY qr_tokens_staff_read
  ON public.qr_tokens
  FOR SELECT
  TO authenticated
  USING (public.auth_is_staff());

REVOKE ALL ON TABLE public.qr_tokens FROM anon;
GRANT SELECT ON TABLE public.qr_tokens TO authenticated;

-- Allowlisted Public Resolver RPC: separate data-access boundary from internal authenticated resolvers.
CREATE OR REPLACE FUNCTION public.resolve_public_qr_token(p_token text)
RETURNS TABLE (
  status text,
  entity_type text,
  sku text,
  equipment_name text,
  brand text,
  category text,
  public_image_url text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.qr_tokens%ROWTYPE;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9]{8,24}$' THEN
    RETURN QUERY SELECT 'unknown'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  SELECT * INTO v_row FROM public.qr_tokens WHERE token = p_token LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'unknown'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_row.status = 'retired' THEN
    RETURN QUERY SELECT 'retired'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_row.entity_type IN ('rack', 'shelf', 'location') THEN
    RETURN QUERY SELECT 'internal_only'::text, v_row.entity_type, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_row.entity_type = 'equipment_unit' THEN
    RETURN QUERY
    SELECT
      'resolved'::text,
      v_row.entity_type,
      COALESCE(u.asset_tag, u.barcode, p.asset_code)::text AS sku,
      p.name::text AS equipment_name,
      p.brand::text AS brand,
      c.name::text AS category,
      p.thumbnail_url::text AS public_image_url
    FROM public.product_units u
    JOIN public.products p ON p.id = u.product_id
    LEFT JOIN public.inventory_categories c ON c.id = p.category_id
    WHERE u.id = v_row.entity_id
    LIMIT 1;
    RETURN;
  END IF;

  IF v_row.entity_type = 'equipment_product' THEN
    RETURN QUERY
    SELECT
      'resolved'::text,
      v_row.entity_type,
      p.asset_code::text AS sku,
      p.name::text AS equipment_name,
      p.brand::text AS brand,
      c.name::text AS category,
      p.thumbnail_url::text AS public_image_url
    FROM public.products p
    LEFT JOIN public.inventory_categories c ON c.id = p.category_id
    WHERE p.id = v_row.entity_id
    LIMIT 1;
    RETURN;
  END IF;

  RETURN QUERY SELECT 'unknown'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_public_qr_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_public_qr_token(text) TO anon, authenticated;

COMMIT;
