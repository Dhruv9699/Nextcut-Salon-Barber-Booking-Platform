-- ============================================================================
-- NEXTCUT — DAY 3 MIGRATION (salon browsing + slot availability)
-- Run ONCE in the Supabase SQL Editor AFTER day2.sql has been run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. get_busy_slots
--    Returns only the start_at / end_at of non-cancelled bookings for a given
--    business on a given date (Asia/Kolkata).
--
--    Security model:
--    • SECURITY DEFINER — runs as the function owner, bypassing RLS on the
--      bookings table so anonymous visitors can check slot availability
--      without being able to read any booking row directly.
--    • search_path is pinned to 'public' so a malicious schema cannot shadow
--      the bookings table.
--    • Returns NO customer identifiers, names or payment data — only the
--      minimal time range needed to test for overlap.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_busy_slots(
  p_business_id UUID,
  p_date        DATE
)
RETURNS TABLE (
  slot_start TIMESTAMPTZ,
  slot_end   TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.start_at AS slot_start,
    b.end_at   AS slot_end
  FROM public.bookings b
  WHERE b.business_id = p_business_id
    AND b.status      <> 'cancelled'
    -- Match the booking date in Asia/Kolkata timezone
    AND (b.start_at AT TIME ZONE 'Asia/Kolkata')::date = p_date;
$$;

-- Allow any authenticated or anonymous caller to execute this function.
-- Direct SELECT on bookings is still blocked by RLS for anonymous callers;
-- the function is the only sanctioned read path for availability checks.
REVOKE ALL ON FUNCTION public.get_busy_slots(UUID, DATE) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_busy_slots(UUID, DATE) TO anon;
GRANT  EXECUTE ON FUNCTION public.get_busy_slots(UUID, DATE) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Index to make the busy-slot lookup fast
--    (business_id, start_at) covers the WHERE clause above.
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_bookings_biz_start
  ON public.bookings (business_id, start_at)
  WHERE status <> 'cancelled';

-- ============================================================================
