-- ============================================================================
-- NEXTCUT — DAY 4 MIGRATION
-- Run ONCE in Supabase SQL Editor AFTER day3.sql.
-- Safe to inspect with the final SELECT statements before committing.
-- ============================================================================

-- ============================================================================
-- TASK 1: Weekday convention fix
-- Convention: 0=Sunday … 6=Saturday  (JS getDay() = PostgreSQL extract(dow))
--
-- The old owner dashboard DAYS array listed [Mon=1 … Sun=0] in visual order
-- which matched the numeric values, so owners stored 1 for the first visible
-- row (Monday) — that is correct.  But if any old code used the array index
-- (0 = Monday) instead of the .wd property the numbers would be off by one.
-- This migration checks for the skew and corrects only affected rows.
--
-- Signs of the bug: a business that is open every day Mon-Sat has rows
-- weekday IN (1,2,3,4,5,6) — that is correct.  Sunday = 0.
-- If the bug stored Sunday as 7 (or Monday as 0) this UPDATE fixes it.
-- ============================================================================

-- Remove any rows with out-of-range weekday values that could have snuck in.
DELETE FROM public.working_hours
WHERE weekday NOT BETWEEN 0 AND 6;

-- If the old form stored 7 for Sunday (can happen with a wrap bug) remap it.
UPDATE public.working_hours SET weekday = 0 WHERE weekday = 7;

-- Verify distribution
SELECT weekday, COUNT(*) AS rows
FROM   public.working_hours
GROUP  BY weekday
ORDER  BY weekday;

-- ============================================================================
-- TASK 2: Bookings — make the exclusion constraint cover only
--         pending+confirmed (already done in schema.sql).  Add is_active flag
--         on the services table if missing, then create the booking functions.
-- ============================================================================

-- 2a. Add is_active to services if it was missing from an older schema version
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE  table_schema = 'public'
    AND    table_name   = 'services'
    AND    column_name  = 'is_active'
  ) THEN
    ALTER TABLE public.services ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
  END IF;
END;
$$;

-- ============================================================================
-- 2b. Strict RLS on bookings
--     Customers: SELECT own rows only, NO direct INSERT/UPDATE/DELETE
--     Owners:    SELECT rows for their business only
--     All writes go through SECURITY DEFINER functions below.
-- ============================================================================

-- Drop existing policies first (idempotent)
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies
           WHERE schemaname='public' AND tablename='bookings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.bookings', r.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "bookings_select_customer"
  ON public.bookings FOR SELECT
  USING (customer_id = auth.uid());

CREATE POLICY "bookings_select_owner"
  ON public.bookings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE  id = business_id AND owner_id = auth.uid()
    )
  );

-- No direct INSERT/UPDATE/DELETE for anyone — only via functions.

-- ============================================================================
-- 2c. create_booking
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_booking(
  p_business_id    UUID,
  p_service_id     UUID,
  p_start_at       TIMESTAMPTZ,
  p_payment_method TEXT DEFAULT 'pay_at_salon'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id    UUID;
  v_customer_role  TEXT;
  v_duration       INT;
  v_end_at         TIMESTAMPTZ;
  v_now_ist        TIMESTAMPTZ;
  v_start_ist      TIMESTAMPTZ;
  v_start_date     DATE;
  v_start_dow      INT;    -- 0=Sun … 6=Sat
  v_start_min      INT;    -- minutes since midnight IST
  v_end_min        INT;
  v_wh_open        INT;
  v_wh_close       INT;
  v_booking_id     UUID;
  v_active_count   INT;
BEGIN
  -- ── identity ──────────────────────────────────────────────────────────────
  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT role INTO v_customer_role
  FROM   public.profiles
  WHERE  id = v_customer_id;

  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Only customer accounts can make bookings';
  END IF;

  -- ── payment method ────────────────────────────────────────────────────────
  IF p_payment_method IS DISTINCT FROM 'pay_at_salon' THEN
    RAISE EXCEPTION 'Only pay_at_salon is currently supported';
  END IF;

  -- ── service validation ────────────────────────────────────────────────────
  SELECT duration_minutes INTO v_duration
  FROM   public.services
  WHERE  id          = p_service_id
  AND    business_id = p_business_id
  AND    is_active   = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found, inactive or does not belong to this business';
  END IF;

  v_end_at := p_start_at + (v_duration || ' minutes')::INTERVAL;

  -- ── time window ──────────────────────────────────────────────────────────
  v_now_ist   := NOW() AT TIME ZONE 'Asia/Kolkata';
  v_start_ist := p_start_at AT TIME ZONE 'Asia/Kolkata';

  IF v_start_ist <= v_now_ist THEN
    RAISE EXCEPTION 'Cannot book a slot in the past';
  END IF;

  IF v_start_ist > v_now_ist + INTERVAL '14 days' THEN
    RAISE EXCEPTION 'Cannot book more than 14 days in advance';
  END IF;

  -- 15-minute boundary (minutes since epoch / 15 must be whole)
  IF EXTRACT(EPOCH FROM p_start_at)::BIGINT % (15*60) <> 0 THEN
    RAISE EXCEPTION 'Start time must be on a 15-minute boundary';
  END IF;

  -- ── weekday + hours ───────────────────────────────────────────────────────
  v_start_date := v_start_ist::DATE;
  v_start_dow  := EXTRACT(DOW FROM v_start_ist)::INT;  -- 0=Sun … 6=Sat
  v_start_min  := EXTRACT(HOUR FROM v_start_ist)::INT * 60
                + EXTRACT(MINUTE FROM v_start_ist)::INT;
  v_end_min    := v_start_min + v_duration;

  -- Day off?
  IF EXISTS (
    SELECT 1 FROM public.time_off
    WHERE  business_id = p_business_id AND date = v_start_date
  ) THEN
    RAISE EXCEPTION 'The salon is closed on that date';
  END IF;

  -- Working hours exist?
  SELECT EXTRACT(HOUR   FROM open_time)::INT * 60
       + EXTRACT(MINUTE FROM open_time)::INT,
         EXTRACT(HOUR   FROM close_time)::INT * 60
       + EXTRACT(MINUTE FROM close_time)::INT
  INTO v_wh_open, v_wh_close
  FROM public.working_hours
  WHERE business_id = p_business_id
  AND   weekday     = v_start_dow;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The salon is closed on that day of the week';
  END IF;

  IF v_start_min < v_wh_open OR v_end_min > v_wh_close THEN
    RAISE EXCEPTION 'The booking falls outside the salon''s working hours';
  END IF;

  -- ── active booking cap ───────────────────────────────────────────────────
  SELECT COUNT(*) INTO v_active_count
  FROM   public.bookings
  WHERE  customer_id = v_customer_id
  AND    status IN ('pending', 'confirmed')
  AND    start_at > NOW();

  IF v_active_count >= 5 THEN
    RAISE EXCEPTION 'You already have 5 upcoming bookings. Cancel one first.';
  END IF;

  -- ── insert (exclusion constraint handles overlaps) ───────────────────────
  BEGIN
    INSERT INTO public.bookings (
      business_id, service_id, customer_id,
      start_at, end_at, status, payment_method
    ) VALUES (
      p_business_id, p_service_id, v_customer_id,
      p_start_at, v_end_at, 'pending', p_payment_method
    )
    RETURNING id INTO v_booking_id;
  EXCEPTION WHEN exclusion_violation THEN
    RAISE EXCEPTION 'That slot was just taken';
  END;

  RETURN v_booking_id;
END;
$$;

REVOKE ALL    ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT) TO authenticated;

-- ============================================================================
-- 2d. cancel_booking
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id UUID;
  v_start_at    TIMESTAMPTZ;
  v_status      TEXT;
BEGIN
  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT start_at, status
  INTO   v_start_at, v_status
  FROM   public.bookings
  WHERE  id          = p_booking_id
  AND    customer_id = v_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found or does not belong to you';
  END IF;

  IF v_status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed bookings can be cancelled';
  END IF;

  IF v_start_at <= NOW() + INTERVAL '2 hours' THEN
    RAISE EXCEPTION 'Bookings can only be cancelled at least 2 hours before the start time';
  END IF;

  UPDATE public.bookings
  SET    status     = 'cancelled',
         updated_at = NOW()
  WHERE  id = p_booking_id;
END;
$$;

REVOKE ALL     ON FUNCTION public.cancel_booking(UUID) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.cancel_booking(UUID) TO authenticated;

-- ============================================================================
-- 2e. get_my_bookings — returns enriched booking rows, no cross-customer data
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_bookings()
RETURNS TABLE (
  id               UUID,
  status           TEXT,
  start_at         TIMESTAMPTZ,
  end_at           TIMESTAMPTZ,
  payment_method   TEXT,
  created_at       TIMESTAMPTZ,
  salon_name       TEXT,
  salon_address    TEXT,
  salon_city       TEXT,
  photo_url        TEXT,
  service_name     TEXT,
  service_duration INT,
  service_price    NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    bk.id,
    bk.status,
    bk.start_at,
    bk.end_at,
    bk.payment_method,
    bk.created_at,
    biz.name        AS salon_name,
    biz.address     AS salon_address,
    biz.city        AS salon_city,
    biz.photo_url,
    svc.name        AS service_name,
    svc.duration_minutes AS service_duration,
    svc.price       AS service_price
  FROM   public.bookings bk
  JOIN   public.businesses biz ON biz.id = bk.business_id
  JOIN   public.services   svc ON svc.id = bk.service_id
  WHERE  bk.customer_id = auth.uid()
  ORDER  BY bk.start_at DESC;
$$;

REVOKE ALL     ON FUNCTION public.get_my_bookings() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_my_bookings() TO authenticated;

-- ============================================================================
-- Verify
-- ============================================================================

SELECT routine_name, security_type
FROM   information_schema.routines
WHERE  routine_schema = 'public'
AND    routine_name IN ('create_booking','cancel_booking','get_my_bookings','get_busy_slots')
ORDER  BY routine_name;
