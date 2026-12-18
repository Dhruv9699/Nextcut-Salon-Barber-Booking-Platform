-- ============================================================================
-- NEXTCUT — fix-upi.sql
-- Fixes "column reference is ambiguous" errors in create_booking and
-- get_payment_details caused by RETURNS TABLE column names clashing with
-- table column names inside the function bodies.
--
-- Fix strategy:
--   1. Add #variable_conflict use_column so PostgreSQL prefers the table
--      column over the output variable when both names are identical.
--   2. Qualify every selected column with its table alias so there is never
--      any remaining ambiguity.
--
-- Safe to run once. DROP IF EXISTS is used with exact argument types so a
-- changed return type doesn't block the CREATE.
-- ============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. create_booking
--    Conflict: RETURNS TABLE has "id UUID" — INSERT ... RETURNING id is
--    ambiguous between the output column and bookings.id.
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.create_booking(UUID, UUID, TIMESTAMPTZ, TEXT, UUID);

CREATE FUNCTION public.create_booking(
  p_business_id    UUID,
  p_service_id     UUID,
  p_start_at       TIMESTAMPTZ,
  p_payment_method TEXT DEFAULT 'pay_at_salon',
  p_staff_id       UUID DEFAULT NULL
)
RETURNS TABLE (id UUID, staff_name TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_customer_id   UUID;
  v_customer_role TEXT;
  v_duration      INT;
  v_end_at        TIMESTAMPTZ;
  v_now_ist       TIMESTAMPTZ;
  v_start_ist     TIMESTAMPTZ;
  v_start_date    DATE;
  v_start_dow     INT;
  v_start_min     INT;
  v_end_min       INT;
  v_wh_open       INT;
  v_wh_close      INT;
  v_active_count  INT;
  v_expires_at    TIMESTAMPTZ;
  v_booking_id    UUID;
  v_staff         RECORD;
BEGIN
  -- expire stale unpaid holds first
  UPDATE public.bookings bexp
  SET status = 'cancelled', updated_at = now()
  WHERE bexp.payment_status = 'unpaid'
    AND bexp.expires_at IS NOT NULL AND bexp.expires_at < now()
    AND bexp.status = 'pending';

  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT p.role INTO v_customer_role FROM public.profiles p WHERE p.id = v_customer_id;
  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Only customer accounts can make bookings';
  END IF;

  IF p_payment_method NOT IN ('pay_at_salon', 'upi') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF p_payment_method = 'upi' AND NOT EXISTS (
    SELECT 1 FROM public.business_payment bp WHERE bp.business_id = p_business_id
  ) THEN
    RAISE EXCEPTION 'This salon does not accept UPI payments yet';
  END IF;

  SELECT s.duration_minutes INTO v_duration
  FROM public.services s
  WHERE s.id = p_service_id AND s.business_id = p_business_id AND s.is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found, inactive or does not belong to this business';
  END IF;

  v_end_at    := p_start_at + (v_duration || ' minutes')::INTERVAL;
  v_now_ist   := now() AT TIME ZONE 'Asia/Kolkata';
  v_start_ist := p_start_at AT TIME ZONE 'Asia/Kolkata';

  IF v_start_ist <= v_now_ist THEN RAISE EXCEPTION 'Cannot book a slot in the past'; END IF;
  IF v_start_ist > v_now_ist + INTERVAL '14 days' THEN
    RAISE EXCEPTION 'Cannot book more than 14 days in advance'; END IF;
  IF EXTRACT(EPOCH FROM p_start_at)::BIGINT % (15*60) <> 0 THEN
    RAISE EXCEPTION 'Start time must be on a 15-minute boundary'; END IF;

  v_start_date := v_start_ist::DATE;
  v_start_dow  := EXTRACT(DOW FROM v_start_ist)::INT;
  v_start_min  := EXTRACT(HOUR FROM v_start_ist)::INT*60 + EXTRACT(MINUTE FROM v_start_ist)::INT;
  v_end_min    := v_start_min + v_duration;

  IF EXISTS (SELECT 1 FROM public.time_off t
             WHERE t.business_id = p_business_id AND t.date = v_start_date) THEN
    RAISE EXCEPTION 'The salon is closed on that date'; END IF;

  SELECT EXTRACT(HOUR FROM wh.open_time)::INT*60  + EXTRACT(MINUTE FROM wh.open_time)::INT,
         EXTRACT(HOUR FROM wh.close_time)::INT*60 + EXTRACT(MINUTE FROM wh.close_time)::INT
  INTO v_wh_open, v_wh_close
  FROM public.working_hours wh
  WHERE wh.business_id = p_business_id AND wh.weekday = v_start_dow;
  IF NOT FOUND THEN RAISE EXCEPTION 'The salon is closed on that day of the week'; END IF;
  IF v_start_min < v_wh_open OR v_end_min > v_wh_close THEN
    RAISE EXCEPTION 'The booking falls outside the salon''s working hours'; END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.bookings bchk
  WHERE bchk.customer_id = v_customer_id
    AND bchk.status IN ('pending','confirmed') AND bchk.start_at > now()
    AND NOT (bchk.payment_status = 'unpaid'
             AND bchk.expires_at IS NOT NULL AND bchk.expires_at < now());
  IF v_active_count >= 5 THEN
    RAISE EXCEPTION 'You already have 5 upcoming bookings. Cancel one first.'; END IF;

  v_expires_at := CASE p_payment_method
    WHEN 'upi' THEN now() + INTERVAL '15 minutes'
    ELSE NULL
  END;

  IF p_staff_id IS NOT NULL THEN
    SELECT st.id, st.name INTO v_staff
    FROM public.staff st
    JOIN public.staff_services ss ON ss.staff_id = st.id
    WHERE st.id = p_staff_id AND st.business_id = p_business_id AND st.active
      AND ss.service_id = p_service_id
      AND NOT EXISTS (SELECT 1 FROM public.staff_time_off sto
                      WHERE sto.staff_id = st.id AND sto.date = v_start_date)
      AND NOT EXISTS (SELECT 1 FROM public.bookings bov
                      WHERE bov.staff_id = st.id AND bov.status <> 'cancelled'
                        AND NOT (bov.payment_status='unpaid'
                                 AND bov.expires_at IS NOT NULL AND bov.expires_at < now())
                        AND tstzrange(bov.start_at, bov.end_at)
                            && tstzrange(p_start_at, v_end_at));
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That barber is not available for this service at that time'; END IF;
  END IF;

  <<assign>>
  BEGIN
    IF v_staff.id IS NOT NULL THEN
      BEGIN
        INSERT INTO public.bookings AS bnew (
          business_id, service_id, customer_id, staff_id,
          start_at, end_at, status, payment_method, payment_status, expires_at
        ) VALUES (
          p_business_id, p_service_id, v_customer_id, v_staff.id,
          p_start_at, v_end_at, 'pending', p_payment_method, 'unpaid', v_expires_at
        ) RETURNING bnew.id INTO v_booking_id;
        RETURN QUERY SELECT v_booking_id, v_staff.name::TEXT;
        RETURN;
      EXCEPTION WHEN exclusion_violation THEN
        RAISE EXCEPTION 'That slot was just taken';
      END;
    END IF;

    FOR v_staff IN
      SELECT st2.id, st2.name
      FROM public.staff st2
      JOIN public.staff_services ss2 ON ss2.staff_id = st2.id
      WHERE st2.business_id = p_business_id AND st2.active AND ss2.service_id = p_service_id
        AND NOT EXISTS (SELECT 1 FROM public.staff_time_off sto2
                        WHERE sto2.staff_id = st2.id AND sto2.date = v_start_date)
      ORDER BY (
        SELECT COUNT(*) FROM public.bookings bcnt
        WHERE bcnt.staff_id = st2.id AND bcnt.status <> 'cancelled'
          AND (bcnt.start_at AT TIME ZONE 'Asia/Kolkata')::date = v_start_date
      ) ASC, st2.name ASC
    LOOP
      BEGIN
        INSERT INTO public.bookings AS bnew (
          business_id, service_id, customer_id, staff_id,
          start_at, end_at, status, payment_method, payment_status, expires_at
        ) VALUES (
          p_business_id, p_service_id, v_customer_id, v_staff.id,
          p_start_at, v_end_at, 'pending', p_payment_method, 'unpaid', v_expires_at
        ) RETURNING bnew.id INTO v_booking_id;
        RETURN QUERY SELECT v_booking_id, v_staff.name::TEXT;
        RETURN;
      EXCEPTION WHEN exclusion_violation THEN
        -- try next barber
      END;
    END LOOP;

    RAISE EXCEPTION 'That slot was just taken';
  END assign;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT,UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. get_payment_details
--    Conflicts: output column "upi_id" clashes with bp.upi_id;
--               output column "expires_at" clashes with bk.expires_at.
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_payment_details(UUID);

CREATE FUNCTION public.get_payment_details(p_booking_id UUID)
RETURNS TABLE (
  upi_id     TEXT,
  upi_name   TEXT,
  amount     NUMERIC,
  reference  TEXT,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_customer UUID := auth.uid();
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  RETURN QUERY
  SELECT
    bp.upi_id    AS upi_id,
    bp.upi_name  AS upi_name,
    svc.price    AS amount,
    LEFT(bk.id::TEXT, 8) AS reference,
    bk.expires_at AS expires_at
  FROM public.bookings bk
  JOIN public.services         svc ON svc.id = bk.service_id
  JOIN public.business_payment bp  ON bp.business_id = bk.business_id
  WHERE bk.id             = p_booking_id
    AND bk.customer_id    = v_customer
    AND bk.payment_method = 'upi'
    AND bk.payment_status IN ('unpaid', 'verifying')
    AND (bk.expires_at IS NULL OR bk.expires_at > now());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found, already expired or not a UPI booking';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_payment_details(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payment_details(UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verify
SELECT routine_name FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN ('create_booking', 'get_payment_details')
ORDER BY routine_name;
